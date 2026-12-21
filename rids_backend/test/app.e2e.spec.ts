import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';
import { AppModule } from '../src/app.module';

describe('RIDS Backend End-to-End Customer & Driver Workflows', () => {
  let app: INestApplication;
  let baseUrl: string;
  let accessToken: string;
  let refreshToken: string;
  const driverApiKey = 'test-driver-api-key';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-characters-long';
    process.env.DRIVER_API_KEY = driverApiKey;
    process.env.OTP_PROVIDER = 'sandbox';
    process.env.OTP_EXPOSE_IN_SANDBOX = 'true';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '30';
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

  it('1. Health check works', async () => {
    const res = await request(baseUrl).get('/api/v1/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('2. OTP send, cooldown enforcement, wrong OTP rejection, and verify OTP flow', async () => {
    const sendRes = await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919876543210' })
      .expect(200);

    expect(sendRes.body.challengeId).toBeDefined();
    expect(sendRes.body.sandboxOtp).toMatch(/^\d{6}$/);

    // Immediate resend triggers 429 cooldown
    await request(baseUrl)
      .post('/api/v1/auth/send-otp')
      .send({ phone: '+919876543210' })
      .expect(429);

    // Wrong OTP triggers 401
    await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919876543210',
        otp: '000000',
        challengeId: sendRes.body.challengeId,
      })
      .expect(401);

    // Valid OTP succeeds
    const verifyRes = await request(baseUrl)
      .post('/api/v1/auth/verify-otp')
      .send({
        phone: '+919876543210',
        otp: sendRes.body.sandboxOtp,
        challengeId: sendRes.body.challengeId,
      })
      .expect(200);

    expect(verifyRes.body.accessToken).toBeDefined();
    expect(verifyRes.body.refreshToken).toBeDefined();
    expect(verifyRes.body.isNewUser).toBe(true);

    accessToken = verifyRes.body.accessToken;
    refreshToken = verifyRes.body.refreshToken;
  });

  it('3. Customer registration, profile update, saved places, and emergency contacts', async () => {
    // Reject if terms not accepted
    await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ fullName: 'Aarav Sharma', termsAccepted: false })
      .expect(400);

    const regRes = await request(baseUrl)
      .post('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Aarav Sharma',
        email: 'aarav@rids.in',
        termsAccepted: true,
      })
      .expect(201);

    expect(regRes.body.isProfileComplete).toBe(true);
    expect(regRes.body.fullName).toBe('Aarav Sharma');

    await request(baseUrl)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ language: 'hi', fcmToken: 'sandbox-fcm-token-123' })
      .expect(200);

    const placeRes = await request(baseUrl)
      .post('/api/v1/customer/saved-places')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        label: 'Home',
        placeType: 'HOME',
        address: 'Indiranagar, Bengaluru',
        lat: 12.9784,
        lng: 77.6408,
      })
      .expect(201);
    expect(placeRes.body.placeType).toBe('HOME');

    const contactRes = await request(baseUrl)
      .post('/api/v1/customer/emergency-contacts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Priya Sharma', phone: '+919811112222', relationship: 'Sister' })
      .expect(201);
    expect(contactRes.body.name).toBe('Priya Sharma');
  });

  it('4. Nearby drivers returns empty when none are online (no fake drivers), then shows real registered driver', async () => {
    const emptyRes = await request(baseUrl)
      .get('/api/v1/drivers/nearby?lat=12.9784&lng=77.6408')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(emptyRes.body.drivers).toEqual([]);

    await request(baseUrl)
      .post('/api/v1/driver/register')
      .set('x-driver-api-key', driverApiKey)
      .send({
        id: 'drv-001',
        fullName: 'Vikram Singh',
        phone: '+919900001111',
        vehicleCategory: 'SEDAN',
        vehicleModel: 'Honda City',
        vehicleColor: 'Obsidian Black',
        registrationNumber: 'KA01AB4321',
      })
      .expect(201);

    await request(baseUrl)
      .post('/api/v1/driver/location')
      .set('x-driver-api-key', driverApiKey)
      .send({
        driverId: 'drv-001',
        lat: 12.979,
        lng: 77.641,
        heading: 90,
        isOnline: true,
        isAvailable: true,
        locationSharingEnabled: true,
      })
      .expect(201);

    const nearbyRes = await request(baseUrl)
      .get('/api/v1/drivers/nearby?lat=12.9784&lng=77.6408')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(nearbyRes.body.drivers.length).toBe(1);
    expect(nearbyRes.body.drivers[0].vehicleCategory).toBe('SEDAN');
  });

  it('5. Full ride lifecycle: estimate -> apply coupon -> create trip -> duplicate guard -> WebSocket tracking -> payments -> rating -> history', async () => {
    const pickup = {
      address: '100 Feet Road, Indiranagar, Bengaluru',
      lat: 12.9784,
      lng: 77.6408,
    };
    const drop = {
      address: 'MG Road Metro Station, Bengaluru',
      lat: 12.9756,
      lng: 77.6066,
    };

    const estRes = await request(baseUrl)
      .post('/api/v1/trips/estimate')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ pickup, drop, couponCode: 'RIDS50' })
      .expect(200);

    expect(estRes.body.vehicles.length).toBe(5);
    const sedan = estRes.body.vehicles.find(
      (v: { vehicleCategory: string }) => v.vehicleCategory === 'SEDAN',
    );
    expect(sedan.availableDriverCount).toBe(1);
    expect(sedan.fareBreakdown.discountAmount).toBeGreaterThan(0);

    // Book ride
    const tripRes = await request(baseUrl)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        pickup,
        drop,
        vehicleCategory: 'SEDAN',
        paymentMethod: 'UPI',
        couponCode: 'RIDS50',
        idempotencyKey: 'idem-trip-001',
      })
      .expect(201);

    const tripId = tripRes.body.id as string;
    const shareToken = tripRes.body.shareToken as string;
    expect(tripRes.body.status).toBe('SEARCHING_FOR_DRIVER');

    // Duplicate booking prevention (different idempotency key while active trip exists)
    await request(baseUrl)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        pickup,
        drop,
        vehicleCategory: 'BIKE',
        paymentMethod: 'CASH',
        idempotencyKey: 'idem-trip-002',
      })
      .expect(409);

    // Connect Socket.IO client for real-time tracking
    const socket: Socket = io(`${baseUrl}/ws`, {
      auth: { token: accessToken },
      transports: ['websocket'],
    });

    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => {
        socket.emit('trip:subscribe', { tripId }, () => resolve());
      });
      socket.on('connect_error', reject);
    });

    const assignedPromise = new Promise<Record<string, unknown>>((resolve) => {
      socket.once('trip:driver_assigned', resolve);
    });
    const locationPromise = new Promise<Record<string, unknown>>((resolve) => {
      socket.once('driver:location_updated', resolve);
    });
    const chatPromise = new Promise<Record<string, unknown>>((resolve) => {
      socket.once('trip:chat_message', resolve);
    });

    // Driver accepts trip
    const acceptRes = await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/accept`)
      .set('x-driver-api-key', driverApiKey)
      .send({ driverId: 'drv-001' })
      .expect(200);
    expect(acceptRes.body.status).toBe('DRIVER_ASSIGNED');

    const assignedEvent = await assignedPromise;
    expect(assignedEvent.status).toBe('DRIVER_ASSIGNED');

    // Driver pushes live GPS location
    await request(baseUrl)
      .post('/api/v1/driver/location')
      .set('x-driver-api-key', driverApiKey)
      .send({
        driverId: 'drv-001',
        lat: 12.9788,
        lng: 77.638,
        heading: 270,
        isOnline: true,
        isAvailable: false,
        locationSharingEnabled: true,
        activeTripId: tripId,
        etaMinutes: 3,
      })
      .expect(201);

    const locEvent = await locationPromise;
    expect(locEvent.lat).toBe(12.9788);

    // Chat message over WebSocket
    socket.emit('trip:chat_send', { tripId, message: 'I am near Gate 2' });
    const chatEvent = await chatPromise;
    expect(chatEvent.message).toBe('I am near Gate 2');

    // Invalid state transition (cannot jump directly from DRIVER_ASSIGNED to TRIP_COMPLETED)
    await request(baseUrl)
      .post(`/api/v1/driver/trips/${tripId}/status`)
      .set('x-driver-api-key', driverApiKey)
      .send({ driverId: 'drv-001', status: 'TRIP_COMPLETED' })
      .expect(409);

    // Valid transitions
    for (const status of [
      'DRIVER_ARRIVING',
      'DRIVER_REACHED_PICKUP',
      'TRIP_STARTED',
      'TRIP_IN_PROGRESS',
      'TRIP_COMPLETED',
    ]) {
      await request(baseUrl)
        .post(`/api/v1/driver/trips/${tripId}/status`)
        .set('x-driver-api-key', driverApiKey)
        .send({
          driverId: 'drv-001',
          status,
          startOtp: status === 'TRIP_STARTED' ? tripRes.body.startOtp : undefined,
        })
        .expect(200);
    }

    socket.disconnect();

    // Shared trip endpoint works
    const shareRes = await request(baseUrl)
      .get(`/api/v1/safety/share/${shareToken}`)
      .expect(200);
    expect(shareRes.body.status).toBe('TRIP_COMPLETED');

    // Payment: failure then retry with verified signature
    const payCreate = await request(baseUrl)
      .post('/api/v1/payments/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tripId, method: 'UPI' })
      .expect(201);

    const failRes = await request(baseUrl)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        paymentId: payCreate.body.paymentId,
        providerOrderId: payCreate.body.providerOrderId,
        simulateFailure: true,
        failureReason: 'UPI PIN incorrect',
      })
      .expect(200);
    expect(failRes.body.verified).toBe(false);
    expect(failRes.body.status).toBe('FAILED');

    // Forged signature rejected
    await request(baseUrl)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        paymentId: payCreate.body.paymentId,
        providerOrderId: payCreate.body.providerOrderId,
        providerPaymentId: 'pay_forged_123',
        signature: 'forged_sig',
      })
      .expect(400);

    // Retry payment with valid sandbox HMAC signature
    const retryCreate = await request(baseUrl)
      .post('/api/v1/payments/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tripId, method: 'UPI' })
      .expect(201);

    const signRes = await request(baseUrl)
      .post('/api/v1/payments/sandbox-sign')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        orderId: retryCreate.body.providerOrderId,
        paymentId: 'pay_sandbox_valid_001',
      })
      .expect(200);

    const verifyPay = await request(baseUrl)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        paymentId: retryCreate.body.paymentId,
        providerOrderId: retryCreate.body.providerOrderId,
        providerPaymentId: 'pay_sandbox_valid_001',
        signature: signRes.body.signature,
      })
      .expect(200);
    expect(verifyPay.body.verified).toBe(true);
    expect(verifyPay.body.receiptNumber).toMatch(/^RCPT-/);

    // Digital receipt
    const rcptRes = await request(baseUrl)
      .get(`/api/v1/payments/${retryCreate.body.paymentId}/receipt`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(rcptRes.body.receiptNumber).toBe(verifyPay.body.receiptNumber);

    // Submit driver rating
    const rateRes = await request(baseUrl)
      .post('/api/v1/ratings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        tripId,
        stars: 5,
        feedbackTags: ['Clean Cab', 'Safe Driving'],
        reviewText: 'Smooth ride across Indiranagar!',
        safetyFeedback: 'Felt very safe',
      })
      .expect(201);
    expect(rateRes.body.stars).toBe(5);

    // Trip history
    const histRes = await request(baseUrl)
      .get('/api/v1/trips/history?tab=completed')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(histRes.body.trips.length).toBe(1);
    expect(histRes.body.trips[0].paymentStatus).toBe('CAPTURED');
  });

  it('6. Safety SOS, Support Ticket, Notifications, Refresh Token & Logout', async () => {
    const sosRes = await request(baseUrl)
      .post('/api/v1/safety/sos')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ lat: 12.9784, lng: 77.6408, notes: 'Testing safety desk alert' })
      .expect(201);
    expect(sosRes.body.status).toBe('DISPATCHED_TO_RIDS_SAFETY_DESK');
    expect(sosRes.body.nationalEmergencyNumber).toBe('112');

    const notifRes = await request(baseUrl)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(notifRes.body.notifications.length).toBeGreaterThan(0);

    const refreshRes = await request(baseUrl)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);
    accessToken = refreshRes.body.accessToken;

    await request(baseUrl)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // Revoked session is rejected
    await request(baseUrl)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
  });
});
