import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import { DatabaseService } from '../src/database/database.service';

describe('RIDS India — 7 Breach Response Simulations, Retention Sweep & Evidence Register', () => {
  let app: INestApplication;
  let baseUrl: string;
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

    const aLogin = await request(baseUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@rids.in', password: 'RidsAdmin@2026!' })
      .expect(200);
    adminToken = aLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Executes all 7 Breach Simulations + Credential Revocation + CERT-In 6h / DPB 72h Assessment', async () => {
    // Seed a customer session that must be revoked during stolen credential drill
    const cOtp = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919866661111' })
      .expect(200);
    const cVer = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919866661111',
        otp: cOtp.body.sandboxOtp,
        challengeId: cOtp.body.challengeId,
      })
      .expect(200);
    const customerToken = cVer.body.accessToken;

    const scenarios = [
      { scenarioType: 'MONGODB_EXPOSURE', title: 'Drill 1: MongoDB Atlas Exposure', certIn: true, dpdp: true },
      { scenarioType: 'RANSOMWARE', title: 'Drill 2: Worker Node Ransomware', certIn: true, dpdp: true },
      { scenarioType: 'STOLEN_ADMIN_CREDENTIALS', title: 'Drill 3: Stolen Admin Credentials', certIn: true, dpdp: true, revokeAll: true },
      { scenarioType: 'DRIVER_TAKEOVER', title: 'Drill 4: Captain Account Takeover', certIn: true, dpdp: true },
      { scenarioType: 'CUSTOMER_LEAKAGE', title: 'Drill 5: Customer Profile Leakage', certIn: true, dpdp: true },
      { scenarioType: 'PAYMENT_COMPROMISE', title: 'Drill 6: Payment Reference Compromise', certIn: true, dpdp: true },
      { scenarioType: 'GPS_EXPOSURE', title: 'Drill 7: GPS Location History Exposure', certIn: true, dpdp: true },
    ];

    for (const s of scenarios) {
      const created = await request(baseUrl)
        .post('/api/v1/admin/india-compliance/breaches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: s.title,
          severity: 'CRITICAL',
          affectedCategories: ['PERSONAL_DATA', s.scenarioType],
          affectedUserCount: 10,
          containmentActions: `Automated containment for ${s.scenarioType}`,
          certInReportable: s.certIn,
          dpdpReportable: s.dpdp,
          scenarioType: s.scenarioType,
        })
        .expect(201);

      expect(created.body.evidence_hash).toHaveLength(64);
      expect(created.body.scenario_type).toBe(s.scenarioType);

      const resolved = await request(baseUrl)
        .patch(`/api/v1/admin/india-compliance/breaches/${created.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'RESOLVED',
          workflowStep: '15_FINAL_REPORT_CLOSED',
          certInRef: `CERTIN-DRILL-${s.scenarioType}`,
          markCertInReported: true,
          markDpbInitialNotified: true,
          markDpbDetailedSubmitted: true,
          markAffectedUsersNotified: true,
          revokeAllActiveSessions: Boolean(s.revokeAll),
          correctiveMeasures: `Verified recovery drill for ${s.scenarioType}`,
          finalReportSummary: `Exercise ${s.scenarioType} passed containment & recovery.`,
        })
        .expect(200);

      expect(resolved.body.workflow_step).toBe('15_FINAL_REPORT_CLOSED');
      expect(resolved.body.dpb_detailed_submitted_at).toBeTruthy();
    }

    // Stolen credential drill revoked active customer sessions immediately
    await request(baseUrl)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(401);
  });

  it('2. Executes Automated Retention Sweep & verifies Documents, Audit Findings & Evidence Register', async () => {
    const dbSvc = app.get(DatabaseService);
    const oldDate = new Date(Date.now() - 120 * 86_400_000).toISOString();

    // Insert an expired OTP challenge & an old completed trip > 90 days ago + a payment ledger row
    dbSvc.db
      .prepare(
        `INSERT INTO otp_challenges (id, phone, otp_hash, salt, attempts, max_attempts, expires_at, consumed, created_at)
         VALUES ('otp_old_1', '+919999999999', 'h', 's', 0, 5, ?, 1, ?)`,
      )
      .run(oldDate, oldDate);

    dbSvc.db
      .prepare(
        `INSERT INTO users (id, phone, full_name, referral_code, created_at, updated_at)
         VALUES ('usr_ret_1', '+919800001234', 'Retention Test', 'RIDSRET1', ?, ?)`,
      )
      .run(oldDate, oldDate);

    dbSvc.db
      .prepare(
        `INSERT INTO trips (id, booking_code, customer_id, vehicle_category, status, pickup_address, pickup_lat, pickup_lng,
           drop_address, drop_lat, drop_lng, distance_km, duration_min,
           base_fare, distance_fare, time_fare, taxes, discount_amount, estimated_fare, final_fare,
           payment_method, payment_status, start_otp, share_token, created_at, updated_at)
         VALUES ('trp_old_1', 'RIDE-RET-001', 'usr_ret_1', 'AUTO', 'TRIP_COMPLETED', 'A', 12.97, 77.59,
           'B', 12.93, 77.62, 5, 15, 30, 50, 10, 5, 0, 95, 95,
           'UPI', 'CAPTURED', '1234', 'shr_ret_1', ?, ?)`,
      )
      .run(oldDate, oldDate);

    dbSvc.db
      .prepare(
        `INSERT INTO payments (id, trip_id, user_id, amount, currency, method, provider, status, created_at, updated_at)
         VALUES ('pay_hold_1', 'trp_old_1', 'usr_ret_1', 95, 'INR', 'UPI', 'sandbox', 'CAPTURED', ?, ?)`,
      )
      .run(oldDate, oldDate);

    const sweep = await request(baseUrl)
      .post('/api/v1/admin/india-compliance/retention/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(sweep.body.expired_otp_deleted).toBeGreaterThanOrEqual(1);
    expect(sweep.body.gps_anonymized).toBeGreaterThanOrEqual(1);
    expect(sweep.body.legal_holds_preserved).toBeGreaterThanOrEqual(1);

    // Statutory payment ledger MUST remain untouched
    const paymentStillExists = dbSvc.db
      .prepare('SELECT id FROM payments WHERE id = ?')
      .get('pay_hold_1');
    expect(paymentStillExists).toBeDefined();

    // Public legal documents & full Admin overview
    const docs = await request(baseUrl).get('/api/v1/privacy/documents').expect(200);
    expect(docs.body.documents.length).toBeGreaterThanOrEqual(10);

    const overview = await request(baseUrl)
      .get('/api/v1/admin/india-compliance/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(overview.body.auditFindings.length).toBeGreaterThanOrEqual(5);
    expect(overview.body.evidenceRegister.length).toBeGreaterThanOrEqual(6);
    expect(overview.body.retentionJobRuns.length).toBeGreaterThanOrEqual(1);
  });
});
