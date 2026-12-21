import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import { DatabaseService } from '../src/database/database.service';

describe('RIDS India DPDP Act 2023, DPDP Rules 2025 & CERT-In Compliance Suite', () => {
  let app: INestApplication;
  let baseUrl: string;
  let customerToken: string;
  let driverToken: string;
  let adminToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.ADMIN_BOOTSTRAP_EMAIL = 'superadmin@rids.in';
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'RidsAdmin@2026!';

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

    // Customer auth
    const cOtp = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919855551111' })
      .expect(200);
    const cVer = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919855551111',
        otp: cOtp.body.sandboxOtp,
        challengeId: cOtp.body.challengeId,
      })
      .expect(200);
    customerToken = cVer.body.accessToken;
    await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fullName: 'Meera Nair',
        email: 'meera@rids.in',
        termsAccepted: true,
      })
      .expect(201);

    // Driver auth
    const dOtp = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '+919955551111' })
      .expect(200);
    const dVer = await request(baseUrl)
      .post('/api/v1/driver/auth/verify-otp')
      .send({
        phone: '+919955551111',
        otp: dOtp.body.sandboxOtp,
        challengeId: dOtp.body.challengeId,
      })
      .expect(200);
    driverToken = dVer.body.accessToken;

    // Admin auth
    const aLogin = await request(baseUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@rids.in', password: 'RidsAdmin@2026!' })
      .expect(200);
    adminToken = aLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Public Privacy Notice, Customer Summary, Easy Consent Withdrawal & Age/Parental Check', async () => {
    const notice = await request(baseUrl)
      .get('/api/v1/privacy/notice')
      .expect(200);
    expect(notice.body.noticeVersion).toBe('DPDP-2025-IN-v2.0');
    expect(notice.body.dataFiduciary.dpoEmail).toBeDefined();

    const summary = await request(baseUrl)
      .get('/api/v1/privacy/customer/summary')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(summary.body.profileSummary.fullName).toBe('Meera Nair');
    expect(summary.body.retentionSchedule).toHaveLength(8);

    // Easy 1-tap consent grant & withdrawal
    await request(baseUrl)
      .post('/api/v1/privacy/customer/consents')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ purposeCode: 'PROMOTIONS_OPTIONAL', granted: true })
      .expect(200);

    const withdrawn = await request(baseUrl)
      .post('/api/v1/privacy/customer/consents')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ purposeCode: 'PROMOTIONS_OPTIONAL', granted: false })
      .expect(200);
    expect(withdrawn.body.granted).toBe(false);

    // Children's data protection: under-18 requires guardian details
    await request(baseUrl)
      .post('/api/v1/privacy/customer/age-check')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ declaredAge: 16 })
      .expect(400);

    const minorRes = await request(baseUrl)
      .post('/api/v1/privacy/customer/age-check')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        declaredAge: 16,
        guardianName: 'Suresh Nair',
        guardianContact: '+919855550000',
        verificationRef: 'DIGILOCKER-VER-01',
      })
      .expect(200);
    expect(minorRes.body.isMinor).toBe(true);
    expect(minorRes.body.verifiableConsentStatus).toBe('VERIFIED');
    expect(minorRes.body.behavioralTrackingBlocked).toBe(true);
  });

  it('2. Captain DPDP Rights, GPS Consent Withdrawal & Data Export', async () => {
    const driverSummary = await request(baseUrl)
      .get('/api/v1/privacy/driver/summary')
      .set('Authorization', `Bearer ${driverToken}`)
      .expect(200);
    expect(driverSummary.body.subjectType).toBe('DRIVER');

    const withdrawGps = await request(baseUrl)
      .post('/api/v1/privacy/driver/consents')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ purposeCode: 'GPS_WORK_TRACKING', granted: false })
      .expect(200);
    expect(withdrawGps.body.granted).toBe(false);

    const exported = await request(baseUrl)
      .get('/api/v1/privacy/driver/export')
      .set('Authorization', `Bearer ${driverToken}`)
      .expect(200);
    expect(exported.body.format).toBe('DPDP_PORTABILITY_JSON_V1');
  });

  it('3. Admin Compliance Dashboard, Erasure Fulfillment (PII Anonymized), 6h CERT-In & 72h DPB Breach Workflow', async () => {
    const erasureReq = await request(baseUrl)
      .post('/api/v1/privacy/customer/requests')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        requestType: 'ERASURE',
        details: 'Erase my personal account data under DPDP Section 12',
      })
      .expect(201);

    const fulfilled = await request(baseUrl)
      .patch(`/api/v1/admin/india-compliance/requests/${erasureReq.body.requestId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'FULFILLED',
        resolutionNotes: 'PII anonymized; statutory tax/audit ledgers preserved.',
      })
      .expect(200);
    expect(fulfilled.body.status).toBe('FULFILLED');
    expect(fulfilled.body.erasureDetails.piiAnonymized).toBe(true);

    // Confirm existing sessions were revoked on erasure (401) and PII was anonymized in DB
    await request(baseUrl)
      .get('/api/v1/privacy/customer/export')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(401);

    const dbSvc = app.get(DatabaseService);
    const anonUser = dbSvc.db
      .prepare('SELECT full_name, email, account_status FROM users WHERE email IS NULL AND full_name = ?')
      .get('Deleted User') as { full_name: string; email: string | null; account_status: string } | undefined;
    expect(anonUser?.full_name).toBe('Deleted User');
    expect(anonUser?.account_status).toBe('ANONYMIZED');

    // Create & escalate Breach Incident (CERT-In 6h + DPB 72h deadlines)
    const breach = await request(baseUrl)
      .post('/api/v1/admin/india-compliance/breaches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Unauthorized API token replay attempt',
        severity: 'HIGH',
        affectedCategories: ['SESSION_METADATA'],
        affectedUserCount: 3,
        containmentActions: 'Revoked affected refresh sessions immediately.',
      })
      .expect(201);
    expect(breach.body.cert_in_deadline_at).toBeDefined();
    expect(breach.body.dpb_72h_deadline_at).toBeDefined();

    const updatedBreach = await request(baseUrl)
      .patch(`/api/v1/admin/india-compliance/breaches/${breach.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CERTIN_REPORTED',
        certInRef: 'CERTIN-2026-TEST-001',
        markCertInReported: true,
        markDpbInitialNotified: true,
        markAffectedUsersNotified: true,
        correctiveMeasures: 'Rotated KMS key and enabled stricter IP rate limit.',
      })
      .expect(200);
    expect(updatedBreach.body.cert_in_ref).toBe('CERTIN-2026-TEST-001');
    expect(updatedBreach.body.dpb_initial_notified_at).toBeTruthy();

    // Verify NTP check endpoint & full Admin Overview
    const ntp = await request(baseUrl)
      .post('/api/v1/admin/india-compliance/ntp-verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(ntp.body.ntpServer).toBeDefined();

    const overview = await request(baseUrl)
      .get('/api/v1/admin/india-compliance/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(overview.body.summary.certInIctRetentionDays).toBe(180);
    expect(overview.body.summary.dpdpRule6SecurityLogDays).toBe(365);
    expect(overview.body.legalRegister.length).toBeGreaterThanOrEqual(8);
    expect(overview.body.processors.length).toBeGreaterThanOrEqual(5);
  });
});
