import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DriverPortalService } from '../src/modules/driver-portal/driver-portal.service';

describe('RIDS Captain Driver App Backend E2E & Concurrency Tests', () => {
  let app: INestApplication;
  let baseUrl: string;
  let customerToken: string;
  let driver1Token: string;
  let driver2Token: string;
  let driver1Id: string;
  let driver2Id: string;
  const driverApiKey = 'test-driver-api-key';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.DRIVER_API_KEY = driverApiKey;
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

    // Authenticate Customer
    const cOtp = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919800000001' })
      .expect(200);
    const cVerify = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919800000001',
        otp: cOtp.body.sandboxOtp,
        challengeId: cOtp.body.challengeId,
      })
      .expect(200);
    customerToken = cVerify.body.accessToken;
    await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ fullName: 'Neha Kapoor', termsAccepted: true })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Driver OTP Auth, Registration, Document Verification Gate & Online/Offline', async () => {
    const sendRes = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '+919900000011' })
      .expect(200);
    expect(sendRes.body.sandboxOtp).toMatch(/^\d{6}$/);

    const verifyRes = await request(baseUrl)
      .post('/api/v1/driver/auth/verify-otp')
      .send({
        phone: '+919900000011',
        otp: sendRes.body.sandboxOtp,
        challengeId: sendRes.body.challengeId,
      })
      .expect(200);

    driver1Token = verifyRes.body.accessToken;
    driver1Id = verifyRes.body.driverId;

    // Register Driver 1 with Auto + documents
    const regRes = await request(baseUrl)
      .post('/api/v1/driver/register')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        fullName: 'Ramesh Gowda',
        email: 'ramesh@rids.in',
        address: 'Indiranagar, Bengaluru',
        dob: '1992-05-14',
        workingCity: 'Bengaluru',
        vehicleCategory: 'AUTO',
        vehicleModel: 'Bajaj RE Compact',
        vehicleColor: 'Black & Green',
        registrationNumber: 'KA03EF7788',
        serviceCategories: ['AUTO'],
        documents: [
          {
            docType: 'DRIVING_LICENCE',
            docNumber: 'KA03-20150001234',
            expiryDate: '2030-12-31',
          },
          {
            docType: 'VEHICLE_RC',
            docNumber: 'KA03EF7788',
            expiryDate: '2032-12-31',
          },
          {
            docType: 'VEHICLE_INSURANCE',
            docNumber: 'INS-998877',
            expiryDate: '2028-12-31',
          },
        ],
      })
      .expect(201);

    expect(regRes.body.verificationStatus).toBe('PENDING');

    // Unverified driver CANNOT go online
    await request(baseUrl)
      .post('/api/v1/driver/availability')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({ goOnline: true, lat: 12.9784, lng: 77.6408 })
      .expect(403);

    // Self-verification sandbox endpoint has been completely removed
    await request(baseUrl)
      .post('/api/v1/driver/verification/sandbox-status')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({ status: 'APPROVED' })
      .expect(404);

    // Approve Driver 1 via internal/admin verification service
    const approved = app
      .get(DriverPortalService)
      .setVerificationStatus(driver1Id, 'APPROVED');
    expect(approved.verificationStatus).toBe('APPROVED');

    // Now Driver 1 CAN go online and share location
    const onlineRes = await request(baseUrl)
      .post('/api/v1/driver/availability')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        goOnline: true,
        lat: 12.9784,
        lng: 77.6408,
        serviceArea: 'Indiranagar',
      })
      .expect(200);
    expect(onlineRes.body.isOnline).toBe(true);
    expect(onlineRes.body.isAvailable).toBe(true);
  });

  it('2. Simultaneous Accept Prevention + Reject + Full Trip & Ledger Earnings', async () => {
    // Register & approve Driver 2 (also AUTO)
    const s2 = await request(baseUrl)
      .post('/api/v1/driver/auth/send-otp')
      .send({ phone: '+919900000022' })
      .expect(200);
    const v2 = await request(baseUrl)
      .post('/api/v1/driver/auth/verify-otp')
      .send({
        phone: '+919900000022',
        otp: s2.body.sandboxOtp,
        challengeId: s2.body.challengeId,
      })
      .expect(200);
    driver2Token = v2.body.accessToken;
    driver2Id = v2.body.driverId;

    await request(baseUrl)
      .post('/api/v1/driver/register')
      .set('Authorization', `Bearer ${driver2Token}`)
      .send({
        fullName: 'Suresh Naik',
        vehicleCategory: 'AUTO',
        vehicleModel: 'Piaggio Ape',
        vehicleColor: 'Black',
        registrationNumber: 'KA05MN9900',
      })
      .expect(201);

    app.get(DriverPortalService).setVerificationStatus(driver2Id, 'APPROVED');

    await request(baseUrl)
      .post('/api/v1/driver/availability')
      .set('Authorization', `Bearer ${driver2Token}`)
      .send({ goOnline: true, lat: 12.979, lng: 77.641 })
      .expect(200);

    // Customer books an AUTO ride
    const tripRes = await request(baseUrl)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pickup: { address: 'Indiranagar 100ft Rd', lat: 12.9784, lng: 77.6408 },
        drop: { address: 'Koramangala Forum', lat: 12.9345, lng: 77.6113 },
        vehicleCategory: 'AUTO',
        paymentMethod: 'ONLINE',
      })
      .expect(201);

    const tripId = tripRes.body.id as string;

    // Both drivers see the request
    const d1Reqs = await request(baseUrl)
      .get('/api/v1/driver/requests')
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);
    expect(d1Reqs.body.newRequests.length).toBe(1);

    // Simultaneous accept race: strictly ONE succeeds, ONE gets 409 Conflict
    const [acc1, acc2] = await Promise.all([
      request(baseUrl)
        .post(`/api/v1/driver/requests/${tripId}/accept`)
        .set('Authorization', `Bearer ${driver1Token}`),
      request(baseUrl)
        .post(`/api/v1/driver/requests/${tripId}/accept`)
        .set('Authorization', `Bearer ${driver2Token}`),
    ]);

    const statuses = [acc1.status, acc2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winnerToken = acc1.status === 200 ? driver1Token : driver2Token;
    const winnerId = acc1.status === 200 ? driver1Id : driver2Id;

    // Complete full trip lifecycle as winning driver
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/arriving`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/arrived`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);

    // Wrong OTP rejected
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/start`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ startOtp: '0000' })
      .expect(400);

    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/start`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ startOtp: tripRes.body.startOtp })
      .expect(200);

    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/in-progress`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);

    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/complete`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);

    // Verify backend financial ledger & earnings
    const earnRes = await request(baseUrl)
      .get('/api/v1/driver/earnings')
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);
    expect(earnRes.body.totalCompletedRides).toBe(1);
    expect(earnRes.body.todayEarnings).toBeGreaterThan(0);
    expect(earnRes.body.platformFees).toBeGreaterThan(0); // FREE plan 15% fee

    const walletRes = await request(baseUrl)
      .get('/api/v1/driver/wallet')
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);
    expect(walletRes.body.transactions.length).toBeGreaterThanOrEqual(2);
    expect(winnerId).toBeDefined();
  });

  it('3. Smart Auto-Accept Opt-In, Subscription Payment Verification & Safety/Support', async () => {
    // Auto-Accept is OFF by default
    const prefs0 = await request(baseUrl)
      .get('/api/v1/driver/auto-accept/preferences')
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);
    expect(prefs0.body.enabled).toBe(false);

    // Enabling without explicit consent fails
    await request(baseUrl)
      .post('/api/v1/driver/auto-accept/preferences')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({ enabled: true, minFare: 80 })
      .expect(400);

    // Enable with explicit consent for AUTO rides >= ₹80 and >= 3 KM
    await request(baseUrl)
      .post('/api/v1/driver/auto-accept/preferences')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        enabled: true,
        consentAccepted: true,
        minTripKm: 3,
        maxTripKm: 40,
        minFare: 80,
        maxPickupKm: 5,
        vehicleCategories: ['AUTO'],
      })
      .expect(200);

    // Driver 2 stays offline so Driver 1 auto-receives eligible booking
    await request(baseUrl)
      .post('/api/v1/driver/availability')
      .set('Authorization', `Bearer ${driver2Token}`)
      .send({ goOnline: false })
      .expect(200);

    // Subscribe Driver 1 to DAILY_PRO (₹19/day) with explicit consent & HMAC verification
    const plansRes = await request(baseUrl)
      .get('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);
    expect(plansRes.body.plans.map((p: { code: string }) => p.code)).toEqual([
      'FREE',
      'DAILY_PRO',
      'MONTHLY_PRO',
    ]);

    const subOrder = await request(baseUrl)
      .post('/api/v1/subscriptions/subscribe')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        planCode: 'DAILY_PRO',
        paymentMethod: 'UPI',
        consentAccepted: true,
      })
      .expect(200);

    const signRes = await request(baseUrl)
      .post('/api/v1/subscriptions/sandbox-sign')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        orderId: subOrder.body.providerOrderId,
        paymentId: 'pay_sub_001',
      })
      .expect(200);

    const subVerify = await request(baseUrl)
      .post('/api/v1/subscriptions/verify')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        subscriptionId: subOrder.body.subscriptionId,
        providerOrderId: subOrder.body.providerOrderId,
        providerPaymentId: 'pay_sub_001',
        signature: signRes.body.signature,
      })
      .expect(200);
    expect(subVerify.body.verified).toBe(true);
    expect(subVerify.body.planCode).toBe('DAILY_PRO');

    // Customer creates eligible AUTO ride -> automatically assigned to Driver 1!
    const autoTrip = await request(baseUrl)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pickup: { address: 'Indiranagar Metro', lat: 12.9784, lng: 77.6408 },
        drop: { address: 'Whitefield ITPL', lat: 12.985, lng: 77.736 },
        vehicleCategory: 'AUTO',
        paymentMethod: 'CASH',
      })
      .expect(201);

    expect(autoTrip.body.status).toBe('DRIVER_ASSIGNED');
    expect(autoTrip.body.driver.id).toBe(driver1Id);

    // Driver 1 completes auto-assigned ride -> 0% platform fee under DAILY_PRO!
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${autoTrip.body.id}/arrived`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${autoTrip.body.id}/start`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({ startOtp: autoTrip.body.startOtp })
      .expect(200);
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${autoTrip.body.id}/complete`)
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);

    // Safety SOS & Support Ticket
    const sosRes = await request(baseUrl)
      .post('/api/v1/driver/safety/sos')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({ lat: 12.98, lng: 77.7, notes: 'Driver safety test' })
      .expect(201);
    expect(sosRes.body.status).toBe('DISPATCHED_TO_RIDS_SAFETY_DESK');

    await request(baseUrl)
      .post('/api/v1/driver/support/tickets')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send({
        category: 'PAYOUT',
        subject: 'Daily Pro check',
        description: 'Confirming 0% fee under Daily Pro.',
      })
      .expect(201);
  });
});
