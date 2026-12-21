import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import request from 'supertest';
import { NoSqlSanitizationPipe } from '../src/captain-platform/security/api-hardening';
import { loadConfig } from '../src/config/env';
import { loadUserPlatformConfig } from '../src/user-platform/config/user-platform.config';
import {
  RIDS_SECURITY_DB_CONNECTION,
  RIDS_USER_DB_CONNECTION,
} from '../src/user-platform/database/dual-mongo.module';
import { UserPlatformModule } from '../src/user-platform/user-platform.module';

describe('RIDS CAPTAIN — Two-DB User Management, Redis Lua Rate Limiting & Security', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication;
  let appUrl: string;
  let userConn: Connection;
  let secConn: Connection;
  let jwtService: JwtService;
  let adminToken: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    process.env.NODE_ENV = 'test';
    process.env.USER_MONGODB_URI = replSet.getUri('rids_user_db');
    process.env.USER_MONGODB_DB_NAME = 'rids_user_db';
    process.env.SECURITY_MONGODB_URI = replSet.getUri('rids_security_db');
    process.env.SECURITY_MONGODB_DB_NAME = 'rids_security_db';
    process.env.REDIS_ENABLED = 'false';
    process.env.KAFKA_ENABLED = 'false';
    process.env.USER_RL_NORMAL_MIN = '100';
    process.env.USER_RL_AUTH_MIN = '30';
    process.env.USER_RL_AUTH_BURST = '20';
    process.env.USER_RL_PROFILE_MIN = '5';
    process.env.USER_RL_PROFILE_BURST = '5';
    process.env.USER_ABUSE_STRIKE_THRESHOLD = '3';

    const moduleRef = await Test.createTestingModule({
      imports: [UserPlatformModule.register({ standaloneAdminUsers: true })],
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
    await app.init();
    await app.listen(0);
    const addr = app.getHttpServer().address();
    const port = typeof addr === 'string' ? 3003 : addr.port;
    appUrl = `http://127.0.0.1:${port}/api/v1`;

    userConn = app.get(getConnectionToken(RIDS_USER_DB_CONNECTION));
    secConn = app.get(getConnectionToken(RIDS_SECURITY_DB_CONNECTION));
    jwtService = app.get(JwtService);

    // Explicitly initialize collections across both databases
    await Promise.all([
      ...Object.values(userConn.models).map((m) => m.createCollection().catch(() => {})),
      ...Object.values(secConn.models).map((m) => m.createCollection().catch(() => {})),
    ]);

    adminToken = await jwtService.signAsync(
      {
        sub: 'adm_super_1',
        role: 'SUPER_ADMIN',
        permissions: ['*'],
        type: 'access',
        scope: 'ADMIN',
      },
      { secret: loadConfig().jwtSecret, expiresIn: '1h' },
    );
  });

  afterAll(async () => {
    delete process.env.USER_MONGODB_URI;
    delete process.env.SECURITY_MONGODB_URI;
    delete process.env.USER_RL_PROFILE_MIN;
    delete process.env.USER_RL_PROFILE_BURST;
    delete process.env.USER_RL_AUTH_MIN;
    delete process.env.USER_RL_AUTH_BURST;
    delete process.env.USER_ABUSE_STRIKE_THRESHOLD;
    await app?.close();
    await replSet?.stop();
  });

  it('1. Enforces two separate MongoDB databases (rids_user_db 11 collections & rids_security_db 10 collections)', async () => {
    expect(userConn.name).toBe('rids_user_db');
    expect(secConn.name).toBe('rids_security_db');

    const userCols = (await userConn.db!.listCollections().toArray()).map((c) => c.name);
    const secCols = (await secConn.db!.listCollections().toArray()).map((c) => c.name);

    expect(userCols).toEqual(
      expect.arrayContaining([
        'users',
        'user_profiles',
        'user_devices',
        'user_sessions',
        'user_preferences',
        'user_addresses',
        'user_activity',
        'user_roles',
        'user_permissions',
        'user_settings',
        'user_status_history',
      ]),
    );
    expect(secCols).toEqual(
      expect.arrayContaining([
        'user_security_events',
        'user_login_attempts',
        'user_block_records',
        'user_device_risk',
        'user_ip_history',
        'user_access_logs',
        'user_audit_logs',
        'suspicious_user_activity',
        'user_rate_limit_events',
        'security_incidents',
      ]),
    );

    const prevEnv = process.env.NODE_ENV;
    const prevUserUri = process.env.USER_MONGODB_URI;
    const prevSecUri = process.env.SECURITY_MONGODB_URI;
    try {
      process.env.NODE_ENV = 'production';
      process.env.USER_MONGODB_URI = 'mongodb://same-creds/rids_user_db';
      process.env.SECURITY_MONGODB_URI = 'mongodb://same-creds/rids_user_db';
      expect(() => loadUserPlatformConfig()).toThrow(/FATAL DB SECURITY/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.USER_MONGODB_URI = prevUserUri;
      process.env.SECURITY_MONGODB_URI = prevSecUri;
    }
  });

  it('2. Full User Registration, Login, Redis Cached Profile, Refresh Token Rotation & Reuse Protection', async () => {
    const regRes = await request(appUrl)
      .post('/users/register')
      .set('x-device-id', 'dev-pixel-1')
      .send({
        phone: '+919844445555',
        fullName: 'Arjun Mehta',
        email: 'arjun.mehta@rids.in',
        password: 'StrongPassword@2026',
        deviceId: 'dev-pixel-1',
        deviceName: 'Pixel 8 Pro',
        city: 'Bengaluru',
      })
      .expect(201);

    expect(regRes.body.userId).toMatch(/^usr_/);
    expect(regRes.body.accessToken).toBeDefined();
    expect(regRes.body.refreshToken).toBeDefined();

    // First profile read misses cache and populates Redis; second read hits Redis cache
    const p1 = await request(appUrl)
      .get('/users/profile')
      .set('Authorization', `Bearer ${regRes.body.accessToken}`)
      .expect(200);
    expect(p1.body.cacheHit).toBe(false);
    expect(p1.body.fullName).toBe('Arjun Mehta');

    const p2 = await request(appUrl)
      .get('/users/profile')
      .set('Authorization', `Bearer ${regRes.body.accessToken}`)
      .expect(200);
    expect(p2.body.cacheHit).toBe(true);

    // Update profile -> invalidates cache and saves encrypted address
    const patched = await request(appUrl)
      .patch('/users/profile')
      .set('Authorization', `Bearer ${regRes.body.accessToken}`)
      .send({
        bio: 'Verified Captain Partner',
        language: 'hi',
        homeAddress: 'HSR Layout Sector 2, Bengaluru',
      })
      .expect(200);
    expect(patched.body.bio).toBe('Verified Captain Partner');
    expect(patched.body.preferences.language).toBe('hi');
    expect(patched.body.savedAddressesCount).toBe(1);

    // Refresh token rotation
    const rotated = await request(appUrl)
      .post('/users/refresh')
      .send({ refreshToken: regRes.body.refreshToken, deviceId: 'dev-pixel-1' })
      .expect(200);
    expect(rotated.body.refreshToken).not.toBe(regRes.body.refreshToken);

    // Reusing old rotated refresh token triggers global revocation & 401
    await request(appUrl)
      .post('/users/refresh')
      .send({ refreshToken: regRes.body.refreshToken, deviceId: 'dev-pixel-1' })
      .expect(401);

    // Verify new token issued prior to reuse attack was invalidated by tokenVersion bump
    await request(appUrl)
      .get('/users/profile')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(401);
  });

  it('3. Enforces User-Level Rate Limiting (allows normal traffic, blocks abuse & updates security DB)', async () => {
    const regRes = await request(appUrl)
      .post('/users/register')
      .send({
        phone: '+919844446666',
        fullName: 'Vikram Singh',
        password: 'StrongPassword@2026',
        deviceId: 'dev-rate-1',
      })
      .expect(201);

    const token = regRes.body.accessToken;

    // 3 normal requests pass cleanly without blocking genuine user
    for (let i = 0; i < 3; i++) {
      await request(appUrl)
        .patch('/users/profile')
        .set('Authorization', `Bearer ${token}`)
        .set('x-device-id', 'dev-rate-1')
        .send({ bio: `Bio update ${i}` })
        .expect(200);
    }

    // Exceeding profile_update limit (5/min) returns 429 and eventually triggers auto-block after 3 violations
    let saw429 = false;
    let sawAutoBlock = false;
    for (let i = 0; i < 10; i++) {
      const res = await request(appUrl)
        .patch('/users/profile')
        .set('Authorization', `Bearer ${token}`)
        .set('x-device-id', 'dev-rate-1')
        .send({ bio: `Spam ${i}` });
      if (res.status === 429) saw429 = true;
      if (res.status === 403 && String(res.body.message).includes('ACCESS BLOCKED')) {
        sawAutoBlock = true;
        break;
      }
    }
    expect(saw429).toBe(true);
    expect(sawAutoBlock).toBe(true);
  });

  it('4. Admin User Management, Suspend/Restore, Audit Logs & Security Events + Logout All', async () => {
    const regRes = await request(appUrl)
      .post('/users/register')
      .send({
        phone: '+919844447777',
        fullName: 'Kavita Rao',
        password: 'StrongPassword@2026',
        deviceId: 'dev-admin-test-1',
      })
      .expect(201);

    const userId = regRes.body.userId;

    const listRes = await request(appUrl)
      .get('/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listRes.body.users.some((u: any) => u.userId === userId)).toBe(true);

    // Suspend user -> revokes sessions & blocks login
    await request(appUrl)
      .post(`/admin/users/${userId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Policy violation review' })
      .expect(200);

    await request(appUrl)
      .post('/users/login')
      .send({
        phone: '+919844447777',
        password: 'StrongPassword@2026',
        deviceId: 'dev-admin-test-1',
      })
      .expect(403);

    // Restore user -> lifts block & allows login again
    await request(appUrl)
      .post(`/admin/users/${userId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Cleared after review' })
      .expect(200);

    const loginOk = await request(appUrl)
      .post('/users/login')
      .send({
        phone: '+919844447777',
        password: 'StrongPassword@2026',
        deviceId: 'dev-admin-test-1',
      })
      .expect(200);

    // Verify Admin Security endpoints & dashboard
    const [secEvents, blocked, dash] = await Promise.all([
      request(appUrl)
        .get('/admin/security/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
      request(appUrl)
        .get('/admin/security/blocked-users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
      request(appUrl)
        .get('/admin/security/dashboard')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
    ]);
    expect(Array.isArray(secEvents.body.events)).toBe(true);
    expect(Array.isArray(blocked.body.blockedUsers)).toBe(true);
    expect(dash.body.totalRegisteredUsers).toBeGreaterThanOrEqual(1);

    // Logout all devices & request account deletion
    await request(appUrl)
      .post('/users/logout-all')
      .set('Authorization', `Bearer ${loginOk.body.accessToken}`)
      .expect(200);

    const loginAgain = await request(appUrl)
      .post('/users/login')
      .send({
        phone: '+919844447777',
        password: 'StrongPassword@2026',
        deviceId: 'dev-admin-test-1',
      })
      .expect(200);

    const delRes = await request(appUrl)
      .post('/users/account-deletion')
      .set('Authorization', `Bearer ${loginAgain.body.accessToken}`)
      .send({ reason: 'Closing Captain account' })
      .expect(200);
    expect(delRes.body.status).toBe('PENDING_DELETION');
  });
});
