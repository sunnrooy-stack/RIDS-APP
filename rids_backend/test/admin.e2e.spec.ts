import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { generateTotpCode } from '../src/modules/admin/admin.rbac';

describe('RIDS Admin Panel Backend E2E, RBAC, MFA & Finance Tests', () => {
  let app: INestApplication;
  let baseUrl: string;
  let superToken: string;
  let financeToken: string;
  let supportToken: string;
  let cityMumbaiToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.ADMIN_BOOTSTRAP_EMAIL = 'superadmin@rids.in';
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'RidsAdmin@2026!';
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.PAYMENT_PROVIDER = 'sandbox';
    process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_secret_key';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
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

  it('1. Unauthorized access blocked & Super Admin login + TOTP MFA + sessions', async () => {
    await request(baseUrl).get('/api/v1/admin/dashboard').expect(401);

    const loginRes = await request(baseUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@rids.in', password: 'RidsAdmin@2026!' })
      .expect(200);

    expect(loginRes.body.accessToken).toBeDefined();
    superToken = loginRes.body.accessToken;

    // Setup & enable TOTP 2FA
    const setupRes = await request(baseUrl)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(201);

    const totp = generateTotpCode(setupRes.body.secret);
    await request(baseUrl)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ code: totp })
      .expect(200);

    // Next login requires MFA challenge
    const mfaChallenge = await request(baseUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@rids.in', password: 'RidsAdmin@2026!' })
      .expect(200);
    expect(mfaChallenge.body.mfaRequired).toBe(true);

    const verified = await request(baseUrl)
      .post('/api/v1/admin/auth/verify-mfa')
      .send({
        mfaToken: mfaChallenge.body.mfaToken,
        code: generateTotpCode(setupRes.body.secret),
      })
      .expect(200);
    superToken = verified.body.accessToken;

    const sessions = await request(baseUrl)
      .get('/api/v1/admin/auth/sessions')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(sessions.body.sessions.length).toBeGreaterThanOrEqual(1);
  });

  it('2. Role-Based Access Control (Finance, Support, City Admin) & Lockout', async () => {
    // Create Finance Manager, Customer Support, and Mumbai City Admin
    await request(baseUrl)
      .post('/api/v1/admin/admins')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        email: 'finance@rids.in',
        password: 'Finance@2026!',
        fullName: 'Meera Iyer',
        role: 'FINANCE_MANAGER',
      })
      .expect(201);

    await request(baseUrl)
      .post('/api/v1/admin/admins')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        email: 'support@rids.in',
        password: 'Support@2026!',
        fullName: 'Kabir Das',
        role: 'CUSTOMER_SUPPORT',
      })
      .expect(201);

    await request(baseUrl)
      .post('/api/v1/admin/admins')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        email: 'mumbai@rids.in',
        password: 'Mumbai@2026!',
        fullName: 'Asha Patil',
        role: 'CITY_ADMIN',
        assignedCity: 'Mumbai',
      })
      .expect(201);

    financeToken = (
      await request(baseUrl)
        .post('/api/v1/admin/auth/login')
        .send({ email: 'finance@rids.in', password: 'Finance@2026!' })
        .expect(200)
    ).body.accessToken;

    supportToken = (
      await request(baseUrl)
        .post('/api/v1/admin/auth/login')
        .send({ email: 'support@rids.in', password: 'Support@2026!' })
        .expect(200)
    ).body.accessToken;

    cityMumbaiToken = (
      await request(baseUrl)
        .post('/api/v1/admin/auth/login')
        .send({ email: 'mumbai@rids.in', password: 'Mumbai@2026!' })
        .expect(200)
    ).body.accessToken;

    // Finance Manager cannot manage admin users or approve drivers
    await request(baseUrl)
      .get('/api/v1/admin/admins')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(403);

    // Support cannot access payouts
    await request(baseUrl)
      .get('/api/v1/admin/payouts')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(403);

    // Lockout after 5 failed attempts on support@rids.in
    for (let i = 0; i < 5; i++) {
      await request(baseUrl)
        .post('/api/v1/admin/auth/login')
        .send({ email: 'support@rids.in', password: 'WrongPassword!' })
        .expect(401);
    }
    await request(baseUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'support@rids.in', password: 'Support@2026!' })
      .expect(403);
  });

  it('3. Full Operations, City Regulatory Gate, Fare Versioning, Dual-Approval Payout, Reports & Audit Logs', async () => {
    // Seed a customer + driver + trip + payment
    const cOtp = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919822223333' })
      .expect(200);
    const cVer = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919822223333',
        otp: cOtp.body.sandboxOtp,
        challengeId: cOtp.body.challengeId,
      })
      .expect(200);
    const cToken = cVer.body.accessToken;
    await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        fullName: 'Vikramaditya Rao',
        email: 'vikram@rids.in',
        termsAccepted: true,
      })
      .expect(201);

    const dOtp = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '+919922223333' })
      .expect(200);
    const dVer = await request(baseUrl)
      .post('/api/v1/driver/auth/verify-otp')
      .send({
        phone: '+919922223333',
        otp: dOtp.body.sandboxOtp,
        challengeId: dOtp.body.challengeId,
      })
      .expect(200);
    const dToken = dVer.body.accessToken;
    const dId = dVer.body.driverId;

    await request(baseUrl)
      .post('/api/v1/driver/register')
      .set('Authorization', `Bearer ${dToken}`)
      .send({
        fullName: 'Karthik Gowda',
        workingCity: 'Bengaluru',
        vehicleCategory: 'SEDAN',
        vehicleModel: 'Dzire',
        vehicleColor: 'White',
        registrationNumber: 'KA01XY9988',
      })
      .expect(201);

    // Mumbai City Admin CANNOT verify Bengaluru driver
    await request(baseUrl)
      .post(`/api/v1/admin/drivers/${dId}/verify`)
      .set('Authorization', `Bearer ${cityMumbaiToken}`)
      .send({ status: 'APPROVED' })
      .expect(403);

    // Super Admin approves Bengaluru driver
    await request(baseUrl)
      .post(`/api/v1/admin/drivers/${dId}/verify`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ status: 'APPROVED', reason: 'All KYC verified' })
      .expect(200);

    // Support role sees masked customer phone/email
    const custListSupport = await request(baseUrl)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    expect(custListSupport.body.customers[0].phone).toContain('****');

    // City regulatory gate: cannot set ACTIVE when regulatoryVerified is false
    await request(baseUrl)
      .post('/api/v1/admin/cities')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        state: 'Telangana',
        city: 'Hyderabad',
        serviceZones: ['HITEC City'],
        pinCodes: '500081',
        availableCategories: ['BIKE', 'AUTO'],
        operatingStatus: 'ACTIVE',
        regulatoryVerified: false,
      })
      .expect(400);

    await request(baseUrl)
      .post('/api/v1/admin/cities')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        state: 'Telangana',
        city: 'Hyderabad',
        serviceZones: ['HITEC City'],
        pinCodes: '500081',
        availableCategories: ['BIKE', 'AUTO'],
        operatingStatus: 'ACTIVE',
        regulatoryVerified: true,
        licenceNumber: 'TS-AGG-2026',
      })
      .expect(201);

    // Fare pricing version increments cleanly
    const fareRes = await request(baseUrl)
      .post('/api/v1/admin/pricing')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        city: 'Bengaluru',
        vehicleCategory: 'SEDAN',
        baseFare: 75,
        perKm: 19,
        perMin: 2.5,
        minFare: 125,
        reason: 'Q4 fuel adjustment',
      })
      .expect(201);
    expect(fareRes.body.version).toBe(2);

    // High-value payout (₹15,000 >= ₹10,000) requires dual approval by 2 distinct admins
    const payout = await request(baseUrl)
      .post('/api/v1/admin/payouts')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ driverId: dId, amount: 15000, payoutRef: 'UPI-998877' })
      .expect(201);
    expect(payout.body.dualApprovalRequired).toBe(true);

    const firstApp = await request(baseUrl)
      .post(`/api/v1/admin/payouts/${payout.body.id}/approve`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'First finance check' })
      .expect(200);
    expect(firstApp.body.status).toBe('AWAITING_SECOND_APPROVAL');

    // Same admin cannot give second approval
    await request(baseUrl)
      .post(`/api/v1/admin/payouts/${payout.body.id}/approve`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'Self second check' })
      .expect(403);

    // Second distinct admin completes approval
    const secondApp = await request(baseUrl)
      .post(`/api/v1/admin/payouts/${payout.body.id}/approve`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ reason: 'Dual sign-off' })
      .expect(200);
    expect(secondApp.body.status).toBe('COMPLETED');

    // Dashboard, CSV export & Audit logs
    const dash = await request(baseUrl)
      .get('/api/v1/admin/dashboard?range=30d')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(dash.body.kpis.totalCustomers).toBeGreaterThanOrEqual(1);

    const csvRes = await request(baseUrl)
      .get('/api/v1/admin/reports/export?type=bookings')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    const audit = await request(baseUrl)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(audit.body.logs.length).toBeGreaterThan(0);
  });
});
