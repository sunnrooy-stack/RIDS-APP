import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';

describe('Remote Config, Live Telemetry & Admin Monitoring', () => {
  let app: INestApplication;
  let baseUrl: string;
  let realtimeGateway: RealtimeGateway;
  const driverApiKey = 'test-telemetry-driver-key-01';
  const driverId = 'driver-telemetry-001';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.DRIVER_API_KEY = driverApiKey;
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new NoSqlSanitizationPipe(),
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0);
    const addr = app.getHttpServer().address();
    const port = typeof addr === 'string' ? 3000 : addr.port;
    baseUrl = `http://127.0.0.1:${port}`;
    realtimeGateway = app.get(RealtimeGateway);

    await request(baseUrl)
      .post('/api/v1/driver/register')
      .set('x-driver-api-key', driverApiKey)
      .send({
        id: driverId,
        fullName: 'Arjun Captain',
        phone: '+919999888877',
        workingCity: 'Bengaluru',
        vehicleCategory: 'BIKE',
        vehicleModel: 'Honda Activa',
        vehicleColor: 'Black',
        registrationNumber: 'KA01AB9999',
      })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Serves non-sensitive remote config with no-store cache headers', async () => {
    const res = await request(baseUrl)
      .get('/api/v1/config/remote')
      .expect(200);

    expect(res.headers['cache-control']).toContain('no-store');
    expect(typeof res.body.configVersion).toBe('string');
    expect(res.body.features.locationGateRequired).toBe(true);
    expect(res.body.tracking.captainIdleIntervalSec).toBeGreaterThanOrEqual(5);
    expect(
      res.body.tracking.captainActiveRideIntervalSec,
    ).toBeGreaterThanOrEqual(3);
    expect(res.body.services.vehicleCategories).toContain('BIKE');
    expect(res.body.services.vehicleCategories).toContain('SUV');
  });

  it('2. Rejects out-of-range GPS coordinates on POST /driver/location', async () => {
    await request(baseUrl)
      .post('/api/v1/driver/location')
      .set('x-driver-api-key', driverApiKey)
      .send({
        driverId,
        lat: 120.5,
        lng: 77.5946,
      })
      .expect(400);

    await request(baseUrl)
      .post('/api/v1/driver/location')
      .set('x-driver-api-key', driverApiKey)
      .send({
        driverId,
        lat: 12.9716,
        lng: 77.5946,
        speed: -5,
      })
      .expect(400);
  });

  it('3. Persists accuracy, speed, heading, recordedAt and scopes broadcasts to authorized rooms only', async () => {
    const emittedRooms: Array<{ room: string; event: string; payload: unknown }> = [];
    const globalEmits: Array<{ event: string }> = [];
    realtimeGateway.server = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => {
          emittedRooms.push({ room, event, payload });
        },
      }),
      emit: (event: string) => {
        globalEmits.push({ event });
      },
    } as never;

    const recordedAt = new Date().toISOString();
    const res = await request(baseUrl)
      .post('/api/v1/driver/location')
      .set('x-driver-api-key', driverApiKey)
      .send({
        driverId,
        lat: 12.9716,
        lng: 77.5946,
        heading: 185,
        accuracy: 6.5,
        speed: 8.2,
        recordedAt,
        isOnline: true,
        isAvailable: true,
        locationSharingEnabled: true,
      })
      .expect(201);

    expect(res.body.updated).toBe(true);
    expect(res.body.recordedAt).toBe(recordedAt);
    // Must NEVER broadcast raw driver GPS globally to unauthorized sockets.
    expect(globalEmits).toHaveLength(0);
    // Must emit strictly to authenticated admin:monitoring room.
    const adminEvent = emittedRooms.find(
      (e) =>
        e.room === 'admin:monitoring' &&
        e.event === 'admin:driver_location_updated',
    );
    expect(adminEvent).toBeDefined();
    expect((adminEvent!.payload as Record<string, unknown>).accuracy).toBe(6.5);
    expect((adminEvent!.payload as Record<string, unknown>).speed).toBe(8.2);
  });

  it('4. Rejects unauthenticated access to /admin/live-monitoring', async () => {
    await request(baseUrl).get('/api/v1/admin/live-monitoring').expect(401);
  });
});
