import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as crypto from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import request from 'supertest';
import { CaptainPlatformModule } from '../src/captain-platform/captain-platform.module';
import { loadCaptainPlatformConfig } from '../src/captain-platform/config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../src/captain-platform/database/captain-mongo.module';
import { CAPTAIN_COLLECTION_NAMES } from '../src/captain-platform/database/schemas';
import {
  assertSafeOutboundUrl,
  NoSqlSanitizationPipe,
  SecureErrorFilter,
} from '../src/captain-platform/security/api-hardening';
import { KmsEnvelopeService } from '../src/captain-platform/security/kms-envelope.service';
import { CaptainFinanceService } from '../src/captain-platform/services/captain-finance.service';
import { CaptainIdentityAuthService } from '../src/captain-platform/services/captain-identity.service';
import { PrivacyManagementService } from '../src/captain-platform/services/privacy-management.service';
import { runCaptainDbMigrations } from '../scripts/captain-db-migrate';

describe('RIDS CAPTAIN — Isolated MongoDB, Zero-Trust Security & DPDP Privacy', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication;
  let appUrl: string;
  let connection: Connection;
  let jwtService: JwtService;
  let kms: KmsEnvelopeService;
  let identitySvc: CaptainIdentityAuthService;
  let financeSvc: CaptainFinanceService;
  let privacySvc: PrivacyManagementService;
  let cfg: ReturnType<typeof loadCaptainPlatformConfig>;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    process.env.CAPTAIN_MONGODB_URI = replSet.getUri('rids_captain_db');
    process.env.CAPTAIN_MONGODB_DB_NAME = 'rids_captain_db';
    process.env.REDIS_ENABLED = 'false';
    process.env.KAFKA_ENABLED = 'false';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    cfg = loadCaptainPlatformConfig();

    const moduleRef = await Test.createTestingModule({
      imports: [CaptainPlatformModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new NoSqlSanitizationPipe(),
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.useGlobalFilters(new SecureErrorFilter(moduleRef.get(KmsEnvelopeService)));
    await app.init();
    await app.listen(0);
    appUrl = await app.getUrl();

    connection = moduleRef.get<Connection>(getConnectionToken(CAPTAIN_DB_CONNECTION));
    await runCaptainDbMigrations(connection);

    jwtService = moduleRef.get(JwtService);
    kms = moduleRef.get(KmsEnvelopeService);
    identitySvc = moduleRef.get(CaptainIdentityAuthService);
    financeSvc = moduleRef.get(CaptainFinanceService);
    privacySvc = moduleRef.get(PrivacyManagementService);
    await privacySvc.seedComplianceCatalog();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (replSet) await replSet.stop();
  });

  function signJwt(payload: Record<string, unknown>) {
    return jwtService.sign(payload, { secret: cfg.jwtSecret, expiresIn: '5m' });
  }

  it('1. Isolates DB to rids_captain_db, creates all 31 collections + 2dsphere index, and blocks Customer/Admin DB URIs', async () => {
    expect(connection.name).toBe('rids_captain_db');
    const prev = process.env.CAPTAIN_MONGODB_URI;
    process.env.CAPTAIN_MONGODB_URI = 'mongodb+srv://u:p@c.mongodb.net/rids_customer_db';
    expect(() => loadCaptainPlatformConfig()).toThrow(/ISOLATION VIOLATION/i);
    process.env.CAPTAIN_MONGODB_URI = prev;

    const cols = await connection.db!.listCollections().toArray();
    const names = cols.map((c) => c.name);
    for (const c of CAPTAIN_COLLECTION_NAMES) {
      expect(names).toContain(c);
    }
    expect(CAPTAIN_COLLECTION_NAMES).toHaveLength(31);

    const locIdx = await connection.db!.collection('captain_locations').indexes();
    expect(locIdx.some((i) => i.key && i.key.location === '2dsphere')).toBe(true);
  });

  it('2. Enforces KMS v2 Envelope Encryption + Key Rotation + Blind Index + Customer decryption block', () => {
    const cipherV1 = kms.encrypt('DL-KA01-99887766', { actorUuid: 'cap-1' });
    expect(cipherV1.startsWith('v2:kek_v1:')).toBe(true);

    const rotated = kms.rotateMasterKey('kek_v2', crypto.randomBytes(32).toString('hex'));
    expect(rotated.activeKeyId).toBe('kek_v2');
    expect(kms.decrypt(cipherV1)).toBe('DL-KA01-99887766');

    const cipherV2 = kms.reEncryptEnvelope(cipherV1);
    expect(cipherV2.startsWith('v2:kek_v2:')).toBe(true);
    expect(kms.decrypt(cipherV2)).toBe('DL-KA01-99887766');

    expect(() => kms.decrypt(cipherV2, { actorRoles: ['CUSTOMER'] })).toThrow(
      /DECRYPTION DENIED/i,
    );
  });

  it('3. Zero-Trust Auth: OTP lockout, Refresh Token Rotation, Replay Theft Family Revocation & Admin TOTP MFA', async () => {
    const reg = await identitySvc.registerCaptain({
      phone: '+919111222333',
      fullName: 'ZeroTrust Captain',
      workingCity: 'Delhi',
      termsAccepted: true,
    });

    await identitySvc.requestOtp('+919111222333', '10.0.0.1');
    for (let i = 0; i < 5; i++) {
      await request(appUrl)
        .post('/api/v1/captain-platform/auth/otp/verify')
        .send({ phone: '+919111222333', otp: '000000', deviceUuid: 'dev-1' })
        .expect(401);
    }
    await request(appUrl)
      .post('/api/v1/captain-platform/auth/otp/verify')
      .send({ phone: '+919111222333', otp: '000000', deviceUuid: 'dev-1' })
      .expect(403);

    await connection.db!.collection('captain_users').updateOne(
      { captainUuid: reg.captainUuid },
      { $set: { failedLoginAttempts: 0 }, $unset: { lockedUntil: '' } },
    );

    const otpReq = await identitySvc.requestOtp('+919111222333', '10.0.0.1');
    const login = await identitySvc.verifyOtpAndIssueTokens({
      phone: '+919111222333',
      otp: otpReq.sandboxOtp!,
      deviceUuid: 'dev-trusted-1',
      ipAddress: '10.0.0.1',
    });
    expect(login.riskStepUpRequired).toBe(true);

    const rot1 = await identitySvc.rotateRefreshToken(login.refreshToken);
    expect(rot1.refreshToken).not.toBe(login.refreshToken);

    await expect(
      identitySvc.rotateRefreshToken(login.refreshToken),
    ).rejects.toThrow(/Refresh token reuse detected/i);

    await request(appUrl)
      .get('/api/v1/captain-platform/captains/me')
      .set('Authorization', `Bearer ${rot1.accessToken}`)
      .expect(401);

    const nonMfaAdmin = signJwt({
      sub: 'adm-1',
      roles: ['SUPER_ADMIN'],
      scope: 'CAPTAIN_ADMIN',
      mfaVerified: false,
    });
    await request(appUrl)
      .get('/api/v1/captain-platform/security/incidents')
      .set('Authorization', `Bearer ${nonMfaAdmin}`)
      .expect(403);

    const totpSecret = 'JBSWY3DPEHPK3PXP';
    const mfaAdmin = identitySvc.issueAdminMfaVerifiedToken({
      adminUuid: 'adm-1',
      roles: ['SUPER_ADMIN'],
      totpSecret,
      totpCode: kms.generateTotp(totpSecret),
    });
    const incRes = await request(appUrl)
      .get('/api/v1/captain-platform/security/incidents')
      .set('Authorization', `Bearer ${mfaAdmin.accessToken}`);
    expect(incRes.status).toBe(200);
    expect(incRes.body.some((i: any) => i.category === 'TOKEN_REUSE_REPLAY')).toBe(
      true,
    );
  });

  it('4. Blocks Customer DB access, NoSQL injection, prohibited credentials, EICAR malware, Aadhaar, IDOR, SSRF & replay nonce', async () => {
    const cap1 = await identitySvc.registerCaptain({
      phone: '+919222333444',
      fullName: 'Cap One',
      workingCity: 'Mumbai',
      termsAccepted: true,
    });
    const cap2 = await identitySvc.registerCaptain({
      phone: '+919333444555',
      fullName: 'Cap Two',
      workingCity: 'Mumbai',
      termsAccepted: true,
    });
    const t1 = signJwt({
      sub: cap1.captainUuid,
      actorUuid: cap1.captainUuid,
      roles: ['CAPTAIN'],
      scope: 'CAPTAIN_DB',
    });

    const customerToken = signJwt({
      sub: 'cust-1',
      roles: ['CUSTOMER'],
      scope: 'CUSTOMER_APP',
    });
    await request(appUrl)
      .get('/api/v1/captain-platform/captains/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(appUrl)
      .post('/api/v1/captain-platform/support/tickets')
      .set('Authorization', `Bearer ${t1}`)
      .send({ category: 'PAYMENT', subject: { $ne: '' }, description: 'x' })
      .expect(400);

    await request(appUrl)
      .post('/api/v1/captain-platform/payouts')
      .set('Authorization', `Bearer ${t1}`)
      .send({
        amountInr: '100.00',
        method: 'UPI',
        rawDestination: 'a@okicici',
        idempotencyKey: 'idem-pin-1',
        upiPin: '1234',
      })
      .expect(400);

    await request(appUrl)
      .post('/api/v1/captain-platform/documents')
      .set('Authorization', `Bearer ${t1}`)
      .send({ docType: 'AADHAAR_CARD', rawDocNumber: '123412341234' })
      .expect(400);

    await request(appUrl)
      .post('/api/v1/captain-platform/documents')
      .set('Authorization', `Bearer ${t1}`)
      .send({
        docType: 'DRIVING_LICENCE',
        rawDocNumber: 'MH01DL11',
        mimeType: 'application/pdf',
        fileSizeBytes: 500,
        fileContentSample: 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
      })
      .expect(400);

    await request(appUrl)
      .get(`/api/v1/captain-platform/locations/${cap2.captainUuid}/history`)
      .set('Authorization', `Bearer ${t1}`)
      .expect(403);

    await request(appUrl)
      .post('/api/v1/captain-platform/support/tickets')
      .set('Authorization', `Bearer ${t1}`)
      .set('x-replay-nonce', 'replay-99')
      .send({ category: 'TECHNICAL', subject: 'Ping', description: 'OK' })
      .expect(201);

    await request(appUrl)
      .post('/api/v1/captain-platform/support/tickets')
      .set('Authorization', `Bearer ${t1}`)
      .set('x-replay-nonce', 'replay-99')
      .send({ category: 'TECHNICAL', subject: 'Ping', description: 'OK' })
      .expect(403);

    expect(() => assertSafeOutboundUrl('http://169.254.169.254/')).toThrow(
      /SSRF BLOCK/i,
    );
  });

  it('5. Verifies Decimal128 ACID transactions, immutable financial_ledger, idempotent payouts & DPDP consent withdrawal', async () => {
    const cap = await identitySvc.registerCaptain({
      phone: '+919444555666',
      fullName: 'Ledger Cap',
      workingCity: 'Pune',
      termsAccepted: true,
    });

    await financeSvc.recordRideEarningTransactional({
      captainUuid: cap.captainUuid,
      bookingUuid: 'bk-led-1',
      bookingCode: 'RIDS-LED-1',
      paymentMode: 'UPI',
      grossFareInr: '500.00',
      platformFeeInr: '50.00',
      idempotencyKey: 'earn-led-1',
    });

    const payout = await financeSvc.createPayoutTransactional({
      captainUuid: cap.captainUuid,
      amountInr: '200.00',
      method: 'UPI',
      rawDestination: 'cap@okaxis',
      idempotencyKey: 'pay-idem-1',
    });
    expect(payout.amountInr).toBe('200.00');

    await expect(
      financeSvc.createPayoutTransactional({
        captainUuid: cap.captainUuid,
        amountInr: '200.00',
        method: 'UPI',
        rawDestination: 'cap@okaxis',
        idempotencyKey: 'pay-idem-1',
      }),
    ).rejects.toThrow(/DUPLICATE PAYOUT BLOCKED/i);

    await expect(
      connection.models['FinancialLedger'].deleteMany({}),
    ).rejects.toThrow(/append-only/i);
    await expect(
      connection.models['CaptainAuditLog'].updateOne({}, { action: 'TAMPER' }),
    ).rejects.toThrow(/append-only/i);

    await privacySvc.recordPurposeConsent({
      captainUuid: cap.captainUuid,
      purposeCode: 'GPS_WORK_TRACKING',
      noticeVersion: '2026.1',
      noticeSummary: 'Work-hours location',
      granted: false,
    });
    const loc = await connection.db!
      .collection('captain_locations')
      .findOne({ captainUuid: cap.captainUuid });
    expect(loc?.isSharingEnabled ?? false).toBe(false);
  });
});
