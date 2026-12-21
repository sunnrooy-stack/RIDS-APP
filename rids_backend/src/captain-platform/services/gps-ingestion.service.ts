import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainDevice,
  CaptainDeviceDocument,
  CaptainLocationHistory,
  CaptainLocationHistoryDocument,
} from '../database/schemas';
import { TelemetryService } from '../observability/telemetry.service';
import { DistributedCircuitBreaker } from '../resilience/circuit-breaker';
import { KmsEnvelopeService } from '../security/kms-envelope.service';
import { KafkaEventBusService } from '../streaming/kafka-event-bus.service';

interface PendingHistoryItem {
  captainUuid: string;
  activeTripUuid?: string;
  location: { type: 'Point'; coordinates: [number, number] };
  encryptedTelemetry: string;
  recordedAt: Date;
  expiresAt: Date;
}

@Injectable()
export class GpsIngestionService implements OnModuleDestroy {
  private readonly cfg = loadCaptainPlatformConfig();
  private readonly batchBuffer: PendingHistoryItem[] = [];
  private readonly flushTimer: NodeJS.Timeout | null = null;
  private readonly mongoBreaker = new DistributedCircuitBreaker('gps-history-batch');

  constructor(
    @InjectModel(CaptainDevice.name, CAPTAIN_DB_CONNECTION)
    private readonly deviceModel: Model<CaptainDeviceDocument>,
    @InjectModel(CaptainLocationHistory.name, CAPTAIN_DB_CONNECTION)
    private readonly historyModel: Model<CaptainLocationHistoryDocument>,
    private readonly redis: RedisClusterService,
    private readonly kafka: KafkaEventBusService,
    private readonly kms: KmsEnvelopeService,
    private readonly telemetry: TelemetryService,
  ) {
    if (process.env.NODE_ENV !== 'test') {
      this.flushTimer = setInterval(() => {
        this.flushBatch().catch(() => {});
      }, 3000);
      this.flushTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.flushTimer) clearInterval(this.flushTimer);
  }

  async ingestPing(input: {
    captainUuid: string;
    deviceUuid?: string;
    city: string;
    lng: number;
    lat: number;
    speedKmh?: number;
    activeTripUuid?: string;
  }) {
    if (input.deviceUuid) {
      const cacheKey = `trusted_dev:${input.captainUuid}:${input.deviceUuid}`;
      const cached = await this.redis.get(cacheKey);
      if (cached === '1') {
        this.telemetry.cacheHitsTotal.inc();
      } else {
        this.telemetry.cacheMissesTotal.inc();
        const dev = await this.deviceModel
          .findOne({
            captainUuid: input.captainUuid,
            deviceUuid: input.deviceUuid,
            isTrusted: true,
          })
          .lean();
        if (dev) await this.redis.set(cacheKey, '1', 300);
      }
    }

    const prevRaw = await this.redis.get(`captain_geo:${input.captainUuid}`);
    if (prevRaw) {
      this.telemetry.cacheHitsTotal.inc();
      const prev = JSON.parse(prevRaw) as { lat: number; lng: number; ts: number };
      const distMeters = this.approxMeters(prev.lat, prev.lng, input.lat, input.lng);
      if (distMeters < 5 && Date.now() - prev.ts < 5000) {
        this.telemetry.gpsDeduplicatedTotal.inc();
        return { accepted: true, deduplicated: true, persistedToMongo: false };
      }
    } else {
      this.telemetry.cacheMissesTotal.inc();
    }

    await this.redis.geoUpsertCaptain(input.city, input.captainUuid, input.lng, input.lat);
    await this.redis.set(
      `captain_geo:${input.captainUuid}`,
      JSON.stringify({ lat: input.lat, lng: input.lng, city: input.city, ts: Date.now() }),
      120,
    );
    this.telemetry.gpsIngestedTotal.inc();

    await this.kafka.publish('captain.location.updated', input.captainUuid, {
      captainUuid: input.captainUuid,
      city: input.city,
      lng: input.lng,
      lat: input.lat,
      activeTripUuid: input.activeTripUuid ?? null,
    });

    const expiresAt = new Date(
      Date.now() + this.cfg.gpsHistoryRetentionDays * 24 * 60 * 60 * 1000,
    );
    this.batchBuffer.push({
      captainUuid: input.captainUuid,
      activeTripUuid: input.activeTripUuid,
      location: { type: 'Point', coordinates: [input.lng, input.lat] },
      encryptedTelemetry: this.kms.encrypt(
        JSON.stringify({ lat: input.lat, lng: input.lng, speedKmh: input.speedKmh ?? 0 }),
      ),
      recordedAt: new Date(),
      expiresAt,
    });

    if (this.batchBuffer.length >= 250) {
      await this.flushBatch();
    }

    return {
      accepted: true,
      deduplicated: false,
      persistedToMongo: false,
      queuedBatchSize: this.batchBuffer.length,
    };
  }

  async flushBatch(): Promise<{ flushedCount: number }> {
    if (this.batchBuffer.length === 0) return { flushedCount: 0 };
    const chunk = this.batchBuffer.splice(0, 500);
    await this.mongoBreaker.execute(async () => {
      await this.historyModel.insertMany(chunk, { ordered: false });
    });
    return { flushedCount: chunk.length };
  }

  getPendingBatchCount(): number {
    return this.batchBuffer.length;
  }

  private approxMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLat = (lat2 - lat1) * 111_320;
    const dLon = (lon2 - lon1) * 111_320 * Math.cos((lat1 * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
  }
}
