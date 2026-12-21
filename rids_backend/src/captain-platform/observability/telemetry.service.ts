import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Injectable,
  NestMiddleware,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import * as crypto from 'node:crypto';
import * as client from 'prom-client';
import { constantTimeEqual } from '../../common/security.util';

@Injectable()
export class TelemetryService {
  readonly registry: client.Registry;
  readonly httpRequestsTotal: client.Counter<string>;
  readonly httpDurationSeconds: client.Histogram<string>;
  readonly gpsIngestedTotal: client.Counter<string>;
  readonly gpsDeduplicatedTotal: client.Counter<string>;
  readonly cacheHitsTotal: client.Counter<string>;
  readonly cacheMissesTotal: client.Counter<string>;
  readonly kafkaPublishedTotal: client.Counter<string>;
  readonly kafkaDlqTotal: client.Counter<string>;
  readonly circuitBreakerStateGauge: client.Gauge<string>;
  readonly securityAlertsTotal: client.Counter<string>;

  constructor() {
    this.registry = new client.Registry();
    this.registry.setDefaultLabels({
      service: 'rids-backend-captain-platform',
      serviceGroup: process.env.CAPTAIN_SERVICE_GROUP ?? 'all',
      region: process.env.CLOUD_REGION ?? 'ap-south-1',
    });

    this.httpRequestsTotal = new client.Counter({
      name: 'rids_http_requests_total',
      help: 'Total HTTP requests processed',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });

    this.httpDurationSeconds = new client.Histogram({
      name: 'rids_http_request_duration_seconds',
      help: 'HTTP latency buckets for P50/P95/P99 computation',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
      registers: [this.registry],
    });

    this.gpsIngestedTotal = new client.Counter({
      name: 'rids_gps_ingested_total',
      help: 'GPS pings ingested into Redis fast path',
      registers: [this.registry],
    });

    this.gpsDeduplicatedTotal = new client.Counter({
      name: 'rids_gps_deduplicated_total',
      help: 'GPS pings deduplicated without MongoDB write',
      registers: [this.registry],
    });

    this.cacheHitsTotal = new client.Counter({
      name: 'rids_redis_cache_hits_total',
      help: 'Redis cluster cache hits',
      registers: [this.registry],
    });

    this.cacheMissesTotal = new client.Counter({
      name: 'rids_redis_cache_misses_total',
      help: 'Redis cluster cache misses',
      registers: [this.registry],
    });

    this.kafkaPublishedTotal = new client.Counter({
      name: 'rids_kafka_events_published_total',
      help: 'Kafka domain events published',
      labelNames: ['topic'],
      registers: [this.registry],
    });

    this.kafkaDlqTotal = new client.Counter({
      name: 'rids_kafka_dlq_total',
      help: 'Kafka events routed to Dead-Letter Queue',
      labelNames: ['topic'],
      registers: [this.registry],
    });

    this.circuitBreakerStateGauge = new client.Gauge({
      name: 'rids_circuit_breaker_state',
      help: 'Circuit breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN)',
      labelNames: ['breaker'],
      registers: [this.registry],
    });

    this.securityAlertsTotal = new client.Counter({
      name: 'rids_security_alerts_total',
      help: 'Zero-Trust security alerts raised',
      labelNames: ['category'],
      registers: [this.registry],
    });
  }

  async renderPrometheus(): Promise<string> {
    return this.registry.metrics();
  }
}

@Injectable()
export class TelemetryObservabilityMiddleware implements NestMiddleware {
  constructor(private readonly telemetry: TelemetryService) {}

  use(req: Request, res: Response, next: NextFunction) {
    if ((req as any).__ridsTelemetryApplied) {
      return next();
    }
    (req as any).__ridsTelemetryApplied = true;

    const startNs = process.hrtime.bigint();
    const requestId =
      (req.headers['x-request-id'] as string) || crypto.randomUUID();
    const incomingTrace = req.headers['traceparent'] as string | undefined;
    const traceId = incomingTrace?.split('-')[1] || crypto.randomBytes(16).toString('hex');
    const spanId = crypto.randomBytes(8).toString('hex');

    res.setHeader('x-request-id', requestId);
    res.setHeader('traceparent', `00-${traceId}-${spanId}-01`);

    res.on('finish', () => {
      const elapsedSec = Number(process.hrtime.bigint() - startNs) / 1e9;
      const route = req.route?.path || req.path || 'unknown';
      const labels = {
        method: req.method,
        route: String(route),
        status: String(res.statusCode),
      };
      this.telemetry.httpRequestsTotal.inc(labels);
      this.telemetry.httpDurationSeconds.observe(labels, elapsedSec);
    });

    next();
  }
}

@Injectable()
export class MetricsScrapeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = (process.env.METRICS_SCRAPE_TOKEN ?? '').trim();
    const isProduction = process.env.NODE_ENV === 'production';

    if (!expected) {
      if (isProduction) {
        throw new UnauthorizedException(
          'METRICS_SCRAPE_TOKEN is required in production.',
        );
      }
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const authHeader = req.headers.authorization ?? '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const headerToken = String(req.headers['x-metrics-token'] ?? '').trim();
    const provided = bearer || headerToken;

    if (!provided || !constantTimeEqual(provided, expected)) {
      throw new UnauthorizedException('Invalid metrics scrape token.');
    }
    return true;
  }
}

@Controller('captain-platform/metrics')
@UseGuards(MetricsScrapeGuard)
export class CaptainMetricsController {
  constructor(private readonly telemetry: TelemetryService) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getMetrics(): Promise<string> {
    return this.telemetry.renderPrometheus();
  }
}
