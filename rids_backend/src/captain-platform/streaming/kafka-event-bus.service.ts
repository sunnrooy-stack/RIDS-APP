import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Kafka, Partitioners, Producer } from 'kafkajs';
import { v4 as uuidv4 } from 'uuid';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { TelemetryService } from '../observability/telemetry.service';

export const CAPTAIN_KAFKA_TOPICS = [
  'captain.location.updated',
  'captain.availability.changed',
  'captain.ride.requested',
  'captain.ride.accepted',
  'captain.ride.rejected',
  'captain.ride.assigned',
  'captain.trip.started',
  'captain.trip.completed',
  'captain.earnings.updated',
  'captain.payment.updated',
  'captain.security.alert',
] as const;

export type CaptainKafkaTopic = (typeof CAPTAIN_KAFKA_TOPICS)[number];

export interface VersionedKafkaEvent<T = Record<string, unknown>> {
  eventId: string;
  schemaVersion: '1.0';
  topic: CaptainKafkaTopic;
  partitionKey: string;
  timestamp: string;
  payload: T;
}

@Injectable()
export class KafkaEventBusService implements OnModuleInit, OnModuleDestroy {
  private readonly cfg = loadCaptainPlatformConfig();
  private readonly kafka: Kafka | null = null;
  private producer: Producer | null = null;
  private readonly handlers = new Map<
    string,
    Array<(evt: VersionedKafkaEvent) => Promise<void>>
  >();
  private readonly dlqBuffer: Array<{
    dlqTopic: string;
    event: VersionedKafkaEvent;
    error: string;
    failedAt: string;
  }> = [];

  constructor(
    private readonly redis: RedisClusterService,
    private readonly telemetry: TelemetryService,
  ) {
    if (this.cfg.kafkaEnabled) {
      this.kafka = new Kafka({
        clientId: `rids-captain-${process.env.CAPTAIN_SERVICE_GROUP ?? 'all'}`,
        brokers: this.cfg.kafkaBrokers.split(',').map((s) => s.trim()),
        ssl: process.env.KAFKA_SSL === 'true',
      });
      this.producer = this.kafka.producer({
        createPartitioner: Partitioners.DefaultPartitioner,
        idempotent: true,
        maxInFlightRequests: 5,
      });
    }
  }

  async onModuleInit() {
    if (this.producer) await this.producer.connect().catch(() => {});
  }

  async onModuleDestroy() {
    if (this.producer) await this.producer.disconnect().catch(() => {});
  }

  subscribe(
    topic: CaptainKafkaTopic,
    handler: (evt: VersionedKafkaEvent) => Promise<void>,
  ) {
    const existing = this.handlers.get(topic) ?? [];
    existing.push(handler);
    this.handlers.set(topic, existing);
  }

  async publish<T extends Record<string, unknown>>(
    topic: CaptainKafkaTopic,
    partitionKey: string,
    payload: T,
    explicitEventId?: string,
  ): Promise<VersionedKafkaEvent<T>> {
    const event: VersionedKafkaEvent<T> = {
      eventId: explicitEventId ?? uuidv4(),
      schemaVersion: '1.0',
      topic,
      partitionKey,
      timestamp: new Date().toISOString(),
      payload,
    };

    this.telemetry.kafkaPublishedTotal.inc({ topic });

    if (this.producer) {
      await this.producer.send({
        topic,
        acks: -1,
        messages: [
          {
            key: partitionKey,
            value: JSON.stringify(event),
            headers: {
              schemaVersion: event.schemaVersion,
              eventId: event.eventId,
            },
          },
        ],
      });
      return event;
    }

    await this.dispatchToLocalConsumers(event);
    return event;
  }

  async dispatchToLocalConsumers(
    event: VersionedKafkaEvent,
    maxRetries = 2,
  ): Promise<{ delivered: boolean; deduplicated?: boolean; sentToDlq?: boolean }> {
    const dedupKey = `kafka_dedup:${event.topic}:${event.eventId}`;
    const acquired = await this.redis.acquireLock(dedupKey, 3600);
    if (!acquired) return { delivered: false, deduplicated: true };

    const topicHandlers = this.handlers.get(event.topic) ?? [];
    for (const handler of topicHandlers) {
      let attempt = 0;
      let lastErr: unknown;
      while (attempt <= maxRetries) {
        try {
          await handler(event);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          attempt++;
        }
      }
      if (lastErr) {
        const dlqTopic = `${event.topic}.dlq`;
        this.dlqBuffer.push({
          dlqTopic,
          event,
          error: (lastErr as Error).message,
          failedAt: new Date().toISOString(),
        });
        this.telemetry.kafkaDlqTotal.inc({ topic: event.topic });
        if (this.producer) {
          await this.producer.send({
            topic: dlqTopic,
            messages: [
              {
                key: event.partitionKey,
                value: JSON.stringify({ dlqTopic, event, error: (lastErr as Error).message }),
              },
            ],
          });
        }
        return { delivered: false, sentToDlq: true };
      }
    }
    return { delivered: true };
  }

  getDlqMessages() {
    return [...this.dlqBuffer];
  }
}
