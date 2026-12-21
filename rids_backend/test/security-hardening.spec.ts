import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import {
  constantTimeEqual,
  resolveCorsOriginConfig,
} from '../src/common/security.util';

describe('RIDS Backend Global Security Hardening', () => {
  let app: INestApplication;
  let baseUrl: string;
  const driverApiKey = 'test-hardened-driver-key-01';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.DRIVER_API_KEY = driverApiKey;
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.OTP_RATE_LIMIT_PER_PHONE_MIN = '5';
    process.env.OTP_RATE_LIMIT_PER_IP_MIN = '25';
    delete process.env.METRICS_SCRAPE_TOKEN;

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
  });

  afterAll(async () => {
    delete process.env.METRICS_SCRAPE_TOKEN;
    await app.close();
  });

  it('1. Rejects NoSQL operators globally on non-captain endpoints', async () => {
    await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: { $ne: null } })
      .expect(400);

    await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919876543210', upiPin: '1234' })
      .expect(400);
  });

  it('2. Blocks OTP SMS-bombing after 5 requests per phone per minute', async () => {
    const targetPhone = '+919811122233';
    for (let i = 0; i < 5; i += 1) {
      await request(baseUrl)
        .post('/api/v1/auth/send-otp')
        .send({ phone: targetPhone })
        .expect(200);
    }

    const blocked = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: targetPhone })
      .expect(429);

    expect(String(blocked.body.message)).toContain('Too many OTP requests');
  });

  it('3. Enforces constant-time DriverApiGuard key check', async () => {
    expect(constantTimeEqual('secret-key', 'secret-key')).toBe(true);
    expect(constantTimeEqual('secret-key', 'secret-kex')).toBe(false);
    expect(constantTimeEqual('', 'secret-key')).toBe(false);

    await request(baseUrl)
      .post('/api/v1/driver/trips/non-existent-trip/accept')
      .set('x-driver-api-key', 'wrong-driver-key')
      .send({ driverId: 'drv_1' })
      .expect(401);

    const allowedRes = await request(baseUrl)
      .post('/api/v1/driver/trips/non-existent-trip/accept')
      .set('x-driver-api-key', driverApiKey)
      .send({ driverId: 'drv_1' });
    expect(allowedRes.status).not.toBe(401);
  });

  it('4. Protects Prometheus metrics with MetricsScrapeGuard token and production lock', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'rids-prom-scrape-secret-99';
    try {
      await request(baseUrl)
        .get('/api/v1/captain-platform/metrics')
        .expect(401);

      await request(baseUrl)
        .get('/api/v1/captain-platform/metrics')
        .set('Authorization', 'Bearer wrong-token')
        .expect(401);

      const okRes = await request(baseUrl)
        .get('/api/v1/captain-platform/metrics')
        .set('Authorization', 'Bearer rids-prom-scrape-secret-99')
        .expect(200);
      expect(okRes.text).toContain('rids_http_requests_total');

      delete process.env.METRICS_SCRAPE_TOKEN;
      process.env.NODE_ENV = 'production';
      await request(baseUrl)
        .get('/api/v1/captain-platform/metrics')
        .expect(401);
    } finally {
      delete process.env.METRICS_SCRAPE_TOKEN;
      process.env.NODE_ENV = 'test';
    }
  });

  it('5. Blocks wildcard CORS origin in production via resolveCorsOriginConfig', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevCors = process.env.CORS_ORIGIN;
    try {
      process.env.NODE_ENV = 'production';
      process.env.CORS_ORIGIN = '*';
      expect(resolveCorsOriginConfig()).toBe(false);

      process.env.CORS_ORIGIN = 'https://admin.rids.in, https://app.rids.in';
      expect(resolveCorsOriginConfig()).toEqual([
        'https://admin.rids.in',
        'https://app.rids.in',
      ]);

      process.env.NODE_ENV = 'development';
      process.env.CORS_ORIGIN = '*';
      expect(resolveCorsOriginConfig()).toBe(true);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.CORS_ORIGIN = prevCors;
    }
  });
});
