import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';

describe('Fast2SMS Customer OTP Integration & Multi-User Data Isolation', () => {
  let app: INestApplication;
  let baseUrl: string;
  const originalFetch = global.fetch;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.FAST2SMS_API_KEY = 'test-fast2sms-customer-key-01';
    process.env.FAST2SMS_ROUTE = 'q';
    process.env.DRIVER_FAST2SMS_API_KEY = 'test-fast2sms-captain-key-02';
    process.env.DRIVER_FAST2SMS_ROUTE = 'q';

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
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.FAST2SMS_ROUTE = 'q';
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  it('1. Customer & Captain OTP use separate Fast2SMS keys cleanly without exposing sandboxOtp', async () => {
    const fetchCalls: Array<{
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown>;
    }> = [];

    global.fetch = jest.fn(async (input: any, init?: any) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      fetchCalls.push({
        url,
        headers: (init?.headers ?? {}) as Record<string, string>,
        body,
      });
      return new Response(
        JSON.stringify({ return: true, request_id: 'req_123' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as any;

    process.env.OTP_PROVIDER = 'fast2sms';

    const custOtpRes = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+918252825946' })
      .expect(200);

    expect(custOtpRes.body.provider).toBe('fast2sms');
    expect(custOtpRes.body.sandboxOtp).toBeUndefined();
    expect(fetchCalls[0].url).toBe('https://www.fast2sms.com/dev/bulkV2');
    expect(fetchCalls[0].headers.authorization).toBe('test-fast2sms-customer-key-01');
    expect(fetchCalls[0].body.numbers).toBe('8252825946');
    expect(String(fetchCalls[0].body.message)).toContain('RIDS verification OTP');

    const drvOtpRes = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '+919900112233' })
      .expect(200);

    expect(drvOtpRes.body.provider).toBe('fast2sms');
    expect(drvOtpRes.body.sandboxOtp).toBeUndefined();
    expect(fetchCalls).toHaveLength(2);
    expect(fetchCalls[1].headers.authorization).toBe('test-fast2sms-captain-key-02');
    expect(fetchCalls[1].body.numbers).toBe('9900112233');
    expect(String(fetchCalls[1].body.message)).toContain('RIDS CAPTAIN verification OTP');
  });

  it('2. Auto-falls back from Fast2SMS otp route (996) to Quick SMS (q)', async () => {
    const routesTried: string[] = [];

    global.fetch = jest.fn(async (_input: any, init?: any) => {
      const body = JSON.parse(String(init.body));
      routesTried.push(body.route);
      if (body.route === 'otp') {
        return new Response(
          JSON.stringify({
            return: false,
            status_code: 996,
            message: 'Website verification required for OTP route',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ return: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;

    process.env.OTP_PROVIDER = 'fast2sms';
    process.env.FAST2SMS_ROUTE = 'otp';

    await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919876500001' })
      .expect(200);

    expect(routesTried).toEqual(['otp', 'q']);
  });

  it('3. Existing customer preserves all old data; new number registers cleanly with isolated data', async () => {
    // User A registers & saves a Home address
    const otpA1 = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+918252825946' })
      .expect(200);
    const verifyA1 = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+918252825946',
        otp: otpA1.body.sandboxOtp,
        challengeId: otpA1.body.challengeId,
      })
      .expect(200);
    expect(verifyA1.body.isNewUser).toBe(true);

    const tokenA = verifyA1.body.accessToken;
    await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        fullName: 'Sunnny',
        email: 'sunny@rids.in',
        termsAccepted: true,
      })
      .expect(201);

    await request(baseUrl)
      .post('/api/v1/customer/saved-places')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        label: 'Home',
        placeType: 'HOME',
        address: 'Patna Junction, Bihar',
        lat: 25.6039,
        lng: 85.136,
      })
      .expect(201);

    // User A logs in again -> old profile & saved places must stay intact
    const otpA2 = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+918252825946' })
      .expect(200);
    const verifyA2 = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+918252825946',
        otp: otpA2.body.sandboxOtp,
        challengeId: otpA2.body.challengeId,
      })
      .expect(200);
    expect(verifyA2.body.isNewUser).toBe(false);
    expect(verifyA2.body.user.fullName).toBe('Sunnny');
    expect(verifyA2.body.user.email).toBe('sunny@rids.in');

    const placesA = await request(baseUrl)
      .get('/api/v1/customer/saved-places')
      .set('Authorization', `Bearer ${verifyA2.body.accessToken}`)
      .expect(200);
    expect(placesA.body.places).toHaveLength(1);
    expect(placesA.body.places[0].address).toBe('Patna Junction, Bihar');

    // User B (brand new phone number) logs in -> starts fresh without User A data
    const otpB = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919876543299' })
      .expect(200);
    const verifyB = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919876543299',
        otp: otpB.body.sandboxOtp,
        challengeId: otpB.body.challengeId,
      })
      .expect(200);
    expect(verifyB.body.isNewUser).toBe(true);
    expect(verifyB.body.user.fullName).toBeNull();
    expect(verifyB.body.user.id).not.toBe(verifyA2.body.user.id);

    const placesB = await request(baseUrl)
      .get('/api/v1/customer/saved-places')
      .set('Authorization', `Bearer ${verifyB.body.accessToken}`)
      .expect(200);
    expect(placesB.body.places).toEqual([]);
  });
});
