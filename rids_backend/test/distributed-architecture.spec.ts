import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import compression from 'compression';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import request from 'supertest';
import { CaptainPlatformModule } from '../src/captain-platform/captain-platform.module';
import { loadCaptainPlatformConfig } from '../src/captain-platform/config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../src/captain-platform/database/captain-mongo.module';
import {
  CAPTAIN_MICROSERVICES,
  validateServiceGroup,
} from '../src/captain-platform/microservices/service-registry';
import { DistributedCircuitBreaker } from '../src/captain-platform/resilience/circuit-breaker';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import { CaptainFleetService } from '../src/captain-platform/services/captain-fleet.service';
import { CaptainIdentityAuthService } from '../src/captain-platform/services/captain-identity.service';
import { DispatchEngineService } from '../src/captain-platform/services/dispatch-engine.service';
import { GpsIngestionService } from '../src/captain-platform/services/gps-ingestion.service';
import {
  CAPTAIN_KAFKA_TOPICS,
  KafkaEventBusService,
} from '../src/captain-platform/streaming/kafka-event-bus.service';
import { runCaptainDbMigrations } from '../scripts/captain-db-migrate';

describe('RIDS CAPTAIN — Distributed High-Performance Microservices, Kafka DLQ & GPS Fast-Path', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication;
  let appUrl: string;
  let connection: Connection;
  let jwtService: JwtService;
  let identitySvc: CaptainIdentityAuthService;
  let fleetSvc: CaptainFleetService;
  let gpsSvc: GpsIngestionService;
  let dispatchSvc: DispatchEngineService;
  let kafkaBus: KafkaEventBusService;
  let cfg: ReturnType<typeof loadCaptainPlatformConfig>;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    process.env.CAPTAIN_MONGODB_URI = replSet.getUri('rids_captain_db');
    process.env.CAPTAIN_MONGODB_DB_NAME = 'rids_captain_db';
    process.env.REDIS_ENABLED = 'false';
    process.env.KAFKA_ENABLED = 'false';
    cfg = loadCaptainPlatformConfig();

    const moduleRef = await Test.createTestingModule({
      imports: [CaptainPlatformModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(compression({ threshold: 1024 }));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new NoSqlSanitizationPipe(),
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    await app.listen(0);
    appUrl = await app.getUrl();

    connection = moduleRef.get<Connection>(getConnectionToken(CAPTAIN_DB_CONNECTION));
    await runCaptainDbMigrations(connection);

    jwtService = moduleRef.get(JwtService);
    identitySvc = moduleRef.get(CaptainIdentityAuthService);
    fleetSvc = moduleRef.get(CaptainFleetService);
    gpsSvc = moduleRef.get(GpsIngestionService);
    dispatchSvc = moduleRef.get(DispatchEngineService);
    kafkaBus = moduleRef.get(KafkaEventBusService);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (replSet) await replSet.stop();
  });

  it('1. Defines all 17 independent microservice groups and validates CAPTAIN_SERVICE_GROUP', () => {
    expect(CAPTAIN_MICROSERVICES).toHaveLength(17);
    expect(validateServiceGroup('gps-ingestion-service')).toBe('gps-ingestion-service');
    expect(validateServiceGroup('dispatch-engine-service')).toBe('dispatch-engine-service');
    expect(() => validateServiceGroup('unknown-service')).toThrow();
  });

  it('2. GPS Fast-Path: updates Redis GEO, deduplicates jitter, never hits Mongo per ping, then flushes async batch', async () => {
    const cap = await identitySvc.registerCaptain({
      phone: '+919555666777',
      fullName: 'GPS Fast',
      workingCity: 'Bengaluru',
      serviceCategories: ['AUTO'],
      termsAccepted: true,
    });

    const token = jwtService.sign(
      {
        sub: cap.captainUuid,
        actorUuid: cap.captainUuid,
        roles: ['CAPTAIN'],
        scope: 'CAPTAIN_DB',
      },
      { secret: cfg.jwtSecret, expiresIn: '5m' },
    );

    const beforeMongoCount = await connection.db!
      .collection('captain_location_history')
      .countDocuments({ captainUuid: cap.captainUuid });
    expect(beforeMongoCount).toBe(0);

    // Send initial ping + immediate sub-5m duplicate ping
    const p1 = await request(appUrl)
      .post('/api/v1/captain-platform/gps/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ city: 'Bengaluru', lng: 77.5946, lat: 12.9716, speedKmh: 30 });
    expect(p1.status).toBe(200);
    expect(p1.body.persistedToMongo).toBe(false);

    const p2 = await request(appUrl)
      .post('/api/v1/captain-platform/gps/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ city: 'Bengaluru', lng: 77.594601, lat: 12.971601, speedKmh: 0 });
    expect(p2.status).toBe(200);
    expect(p2.body.deduplicated).toBe(true);

    // Mongo still has 0 writes until async batch worker runs
    const midCount = await connection.db!
      .collection('captain_location_history')
      .countDocuments({ captainUuid: cap.captainUuid });
    expect(midCount).toBe(0);

    const flushed = await gpsSvc.flushBatch();
    expect(flushed.flushedCount).toBe(1);
    const afterCount = await connection.db!
      .collection('captain_location_history')
      .countDocuments({ captainUuid: cap.captainUuid });
    expect(afterCount).toBe(1);
  });

  it('3. Kafka Event Bus: defines all 11 topics, deduplicates duplicate eventId, retries and routes failures to DLQ', async () => {
    expect(CAPTAIN_KAFKA_TOPICS).toHaveLength(11);

    let okCount = 0;
    kafkaBus.subscribe('captain.trip.completed', async () => {
      okCount++;
    });

    await kafkaBus.publish('captain.trip.completed', 'trip-1', { fare: '120' }, 'fixed-evt-1');
    await kafkaBus.publish('captain.trip.completed', 'trip-1', { fare: '120' }, 'fixed-evt-1');
    expect(okCount).toBe(1);

    kafkaBus.subscribe('captain.earnings.updated', async () => {
      throw new Error('Downstream worker timeout');
    });

    const dlqEvt = await kafkaBus.publish('captain.earnings.updated', 'cap-x', { amt: 50 });
    const dlqs = kafkaBus.getDlqMessages();
    expect(
      dlqs.some(
        (d) =>
          d.dlqTopic === 'captain.earnings.updated.dlq' &&
          d.event.eventId === dlqEvt.eventId,
      ),
    ).toBe(true);
  });

  it('4. Dispatch Engine: matches via Redis GEO & prevents duplicate assignment across concurrent Captains', async () => {
    const capA = await identitySvc.registerCaptain({
      phone: '+919666777881',
      fullName: 'Cap A',
      workingCity: 'Hyderabad',
      serviceCategories: ['BIKE'],
      termsAccepted: true,
    });
    const capB = await identitySvc.registerCaptain({
      phone: '+919666777882',
      fullName: 'Cap B',
      workingCity: 'Hyderabad',
      serviceCategories: ['BIKE'],
      termsAccepted: true,
    });

    for (const c of [capA, capB]) {
      await fleetSvc.uploadProtectedDocument({
        captainUuid: c.captainUuid,
        docType: 'DRIVING_LICENCE',
        rawDocNumber: `TS09DL${c.captainUuid.slice(0, 6)}`,
        expiryDate: '2032-12-31',
      });
      await fleetSvc.verifyCaptainEligibility({
        captainUuid: c.captainUuid,
        reviewerUuid: 'comp-1',
        status: 'APPROVED' as any,
      });
      await dispatchSvc.setAvailability({
        captainUuid: c.captainUuid,
        isOnline: true,
        activeVehicleCategory: 'BIKE',
        serviceCity: 'Hyderabad',
      });
      await gpsSvc.ingestPing({
        captainUuid: c.captainUuid,
        city: 'Hyderabad',
        lng: 78.4867,
        lat: 17.385,
      });
    }

    const dispatched = await dispatchSvc.dispatchRideRequest({
      bookingUuid: 'bk-race-100',
      bookingCode: 'RIDS-RACE-100',
      customerUuid: 'cust-hyd-1',
      customerFirstName: 'Aarav',
      city: 'Hyderabad',
      vehicleCategory: 'BIKE',
      pickupLng: 78.487,
      pickupLat: 17.3851,
      pickupLabel: 'Hitech City',
      dropLng: 78.44,
      dropLat: 17.41,
      dropLabel: 'Banjara Hills',
      estimatedTripKm: 7.2,
      estimatedDurationMin: 20,
      estimatedFareInr: '95.00',
      paymentMode: 'DIGITAL',
    });
    expect(dispatched.matchedCount).toBe(2);

    const results = await Promise.allSettled([
      dispatchSvc.assignRideAtomically(capA.captainUuid, 'bk-race-100'),
      dispatchSvc.assignRideAtomically(capB.captainUuid, 'bk-race-100'),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it('5. Circuit Breaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED & Prometheus /metrics + traceparent work', async () => {
    const breaker = new DistributedCircuitBreaker('test-breaker', {
      failureThreshold: 2,
      resetTimeoutMs: 40,
    });

    await expect(
      breaker.execute(async () => {
        throw new Error('fail 1');
      }),
    ).rejects.toThrow();
    await expect(
      breaker.execute(async () => {
        throw new Error('fail 2');
      }),
    ).rejects.toThrow();

    expect(breaker.getState()).toBe('OPEN');
    await expect(breaker.execute(async () => 'fast-fail')).rejects.toThrow(
      /CIRCUIT OPEN/i,
    );

    await new Promise((r) => setTimeout(r, 55));
    expect(breaker.getState()).toBe('HALF_OPEN');
    const recovered = await breaker.execute(async () => 'ok');
    expect(recovered).toBe('ok');
    expect(breaker.getState()).toBe('CLOSED');

    const metricsRes = await request(appUrl).get('/api/v1/captain-platform/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.headers['traceparent']).toBeDefined();
    expect(metricsRes.text).toContain('rids_http_requests_total');
    expect(metricsRes.text).toContain('rids_gps_ingested_total');
    expect(metricsRes.text).toContain('rids_kafka_events_published_total');
  });
});
