import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';

describe('Multi-User Customer Data Isolation', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';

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
    await app.close();
  });

  it('Existing customer preserves all old data; new number registers cleanly with isolated data', async () => {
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
