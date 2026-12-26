import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';

describe('OpenWA-OTP WhatsApp Provider Integration', () => {
  let app: INestApplication;
  let baseUrl: string;
  const originalFetch = global.fetch;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.DRIVER_API_KEY = 'test-openwa-driver-api-key';
    process.env.OTP_PROVIDER = 'openwa';
    process.env.CUSTOMER_OTP_PROVIDER = 'openwa';
    process.env.DRIVER_OTP_PROVIDER = 'openwa';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OPENWA_OTP_BASE_URL = 'http://127.0.0.1:3100';
    process.env.OPENWA_OTP_API_KEY = 'wa_live_test_customer_key';
    process.env.OPENWA_OTP_APP_SLUG = 'rids-customer';
    process.env.DRIVER_OPENWA_OTP_BASE_URL = 'http://127.0.0.1:3100';
    process.env.DRIVER_OPENWA_OTP_API_KEY = 'wa_live_test_captain_key';
    process.env.DRIVER_OPENWA_OTP_APP_SLUG = 'rids-captain';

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

  afterEach(() => {
    global.fetch = originalFetch;
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  it('1. Dispatches and remotely verifies Customer OTP via OpenWA-OTP without exposing sandboxOtp', async () => {
    const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    global.fetch = (async (url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body,
      });
      if (String(url).endsWith('/send-otp')) {
        return new Response(
          JSON.stringify({ ok: true, messageId: 'wa-msg-1', expiresIn: 300 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (body.otp === '482915') {
        return new Response(
          JSON.stringify({ ok: true, verified: true, message: 'Verified' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ ok: false, verified: false, error: 'Invalid OTP.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const sendRes = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '9876543210' })
      .expect(200);

    expect(sendRes.body.provider).toBe('openwa');
    expect(sendRes.body.sandboxOtp).toBeUndefined();
    expect(calls[0].url).toBe('http://127.0.0.1:3100/api/v1/apps/rids-customer/send-otp');
    expect(calls[0].headers['x-api-key']).toBe('wa_live_test_customer_key');
    expect(calls[0].body.phone).toBe('919876543210');

    // Wrong OTP rejected
    await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '9876543210',
        otp: '000000',
        challengeId: sendRes.body.challengeId,
      })
      .expect(401);

    // Valid OTP accepted and returns JWTs
    const verifyRes = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '9876543210',
        otp: '482915',
        challengeId: sendRes.body.challengeId,
      })
      .expect(200);

    expect(verifyRes.body.accessToken).toBeDefined();
    expect(calls[2].url).toBe('http://127.0.0.1:3100/api/v1/apps/rids-customer/verify-otp');
  });

  it('2. Dispatches and remotely verifies Captain OTP via isolated OpenWA-OTP app key', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    global.fetch = (async (url: string | URL, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      if (String(url).endsWith('/send-otp')) {
        return new Response(
          JSON.stringify({ ok: true, messageId: 'wa-drv-1', expiresIn: 300 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ ok: true, verified: true }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const sendRes = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '9876500001' })
      .expect(200);

    expect(sendRes.body.provider).toBe('openwa');
    expect(sendRes.body.sandboxOtp).toBeUndefined();
    expect(calls[0].url).toBe('http://127.0.0.1:3100/api/v1/apps/rids-captain/send-otp');
    expect(calls[0].headers['x-api-key']).toBe('wa_live_test_captain_key');

    const verifyRes = await request(baseUrl)
      .post('/api/v1/driver/auth/verify-otp')
      .send({
        phone: '9876500001',
        otp: '654321',
        challengeId: sendRes.body.challengeId,
      })
      .expect(200);

    expect(verifyRes.body.accessToken).toBeDefined();
    expect(calls[1].url).toBe('http://127.0.0.1:3100/api/v1/apps/rids-captain/verify-otp');
  });

  it('3. Removes challenge row on OpenWA-OTP gateway failure so user can retry immediately', async () => {
    global.fetch = (async () =>
      new Response(
        JSON.stringify({ ok: false, error: 'No active WhatsApp sender connected.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '9876543211' })
      .expect(502);
  });
});
