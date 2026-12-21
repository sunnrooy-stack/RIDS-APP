import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import {
  NotificationType,
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums';
import { loadConfig } from '../../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { CreatePaymentDto, VerifyPaymentDto } from './payments.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createPayment(userId: string, dto: CreatePaymentDto) {
    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(dto.tripId) as Record<string, unknown> | undefined;

    if (!trip) throw new NotFoundException('Trip not found');
    if (trip.customer_id !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const amount = Number(trip.final_fare ?? trip.estimated_fare);
    const paymentId = uuidv4();
    const now = new Date().toISOString();
    const config = loadConfig();

    if (dto.method === PaymentMethod.CASH) {
      const receiptNumber = `RCPT-${crypto.randomInt(100000, 999999)}`;
      this.dbService.db
        .prepare(
          `INSERT INTO payments (id, trip_id, user_id, amount, currency, method, provider, status, receipt_number, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'INR', ?, 'cash', ?, ?, ?, ?)`,
        )
        .run(
          paymentId,
          dto.tripId,
          userId,
          amount,
          PaymentMethod.CASH,
          PaymentStatus.PENDING,
          receiptNumber,
          now,
          now,
        );
      this.dbService.db
        .prepare('UPDATE trips SET payment_method = ?, updated_at = ? WHERE id = ?')
        .run(PaymentMethod.CASH, now, dto.tripId);

      return {
        paymentId,
        tripId: dto.tripId,
        amount,
        currency: 'INR',
        method: PaymentMethod.CASH,
        provider: 'cash',
        status: PaymentStatus.PENDING,
        receiptNumber,
      };
    }

    let providerOrderId: string;
    let provider = config.paymentProvider;
    let gatewayKeyId = 'rzp_test_sandbox';

    if (
      config.paymentProvider === 'razorpay' &&
      config.razorpayKeyId &&
      config.razorpayKeySecret
    ) {
      const auth = Buffer.from(
        `${config.razorpayKeyId}:${config.razorpayKeySecret}`,
      ).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency: 'INR',
          receipt: trip.booking_code,
          notes: { tripId: dto.tripId, userId },
        }),
      });
      if (!res.ok) {
        throw new BadRequestException('Unable to initialize Razorpay order');
      }
      const orderData = (await res.json()) as { id: string };
      providerOrderId = orderData.id;
      gatewayKeyId = config.razorpayKeyId;
    } else {
      provider = 'sandbox';
      providerOrderId = `order_rids_${crypto.randomBytes(8).toString('hex')}`;
    }

    this.dbService.db
      .prepare(
        `INSERT INTO payments (id, trip_id, user_id, amount, currency, method, provider, provider_order_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        paymentId,
        dto.tripId,
        userId,
        amount,
        dto.method,
        provider,
        providerOrderId,
        PaymentStatus.PENDING,
        now,
        now,
      );

    return {
      paymentId,
      tripId: dto.tripId,
      amount,
      amountPaise: Math.round(amount * 100),
      currency: 'INR',
      method: dto.method,
      provider,
      gatewayKeyId,
      providerOrderId,
      status: PaymentStatus.PENDING,
    };
  }

  async verifyPayment(userId: string, dto: VerifyPaymentDto) {
    const payment = this.dbService.db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(dto.paymentId) as Record<string, unknown> | undefined;

    if (!payment) throw new NotFoundException('Payment record not found');
    if (payment.user_id !== userId) {
      throw new ForbiddenException('Access denied');
    }
    if (payment.provider_order_id !== dto.providerOrderId) {
      throw new BadRequestException('Order ID mismatch');
    }

    const now = new Date().toISOString();

    if (dto.simulateFailure) {
      const reason = dto.failureReason ?? 'Payment declined or cancelled by user';
      this.dbService.db
        .prepare(
          'UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?',
        )
        .run(PaymentStatus.FAILED, reason, now, dto.paymentId);
      this.dbService.db
        .prepare('UPDATE trips SET payment_status = ?, updated_at = ? WHERE id = ?')
        .run(PaymentStatus.FAILED, now, payment.trip_id as string);

      await this.notificationsService.sendToUser(
        userId,
        'Payment Failed',
        `Payment of ₹${payment.amount} failed. You can retry securely in the app.`,
        NotificationType.PAYMENT_FAILED,
        { tripId: payment.trip_id as string, paymentId: dto.paymentId },
      );

      return {
        verified: false,
        status: PaymentStatus.FAILED,
        failureReason: reason,
      };
    }

    if (!dto.providerPaymentId || !dto.signature) {
      throw new BadRequestException(
        'Missing payment ID or cryptographic signature for verification',
      );
    }

    const config = loadConfig();
    const expectedSignature = crypto
      .createHmac('sha256', config.razorpayKeySecret)
      .update(`${dto.providerOrderId}|${dto.providerPaymentId}`)
      .digest('hex');

    const sigMatches =
      dto.signature.length === expectedSignature.length &&
      crypto.timingSafeEqual(
        Buffer.from(dto.signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8'),
      );

    if (!sigMatches) {
      this.dbService.db
        .prepare(
          'UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?',
        )
        .run(
          PaymentStatus.FAILED,
          'Signature verification failed',
          now,
          dto.paymentId,
        );
      throw new BadRequestException(
        'Payment signature verification failed. Transaction was not marked paid.',
      );
    }

    const receiptNumber =
      (payment.receipt_number as string | null) ??
      `RCPT-${crypto.randomInt(100000, 999999)}`;

    this.dbService.db
      .prepare(
        `UPDATE payments
         SET status = ?, provider_payment_id = ?, failure_reason = NULL, receipt_number = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        PaymentStatus.CAPTURED,
        dto.providerPaymentId,
        receiptNumber,
        now,
        dto.paymentId,
      );

    this.dbService.db
      .prepare(
        'UPDATE trips SET payment_status = ?, payment_method = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        PaymentStatus.CAPTURED,
        payment.method as string,
        now,
        payment.trip_id as string,
      );

    await this.notificationsService.sendToUser(
      userId,
      'Payment Successful',
      `₹${payment.amount} received for your RIDS ride. Receipt: ${receiptNumber}.`,
      NotificationType.PAYMENT_SUCCESS,
      { tripId: payment.trip_id as string, paymentId: dto.paymentId },
    );

    return {
      verified: true,
      status: PaymentStatus.CAPTURED,
      paymentId: dto.paymentId,
      receiptNumber,
      amount: payment.amount,
      currency: payment.currency,
    };
  }

  /**
   * Sandbox helper endpoint ONLY available in non-production environments to compute
   * the HMAC-SHA256 signature for Razorpay sandbox checkout simulation.
   */
  generateSandboxSignature(orderId: string, paymentId: string): string {
    const config = loadConfig();
    if (config.nodeEnv === 'production' || config.paymentProvider !== 'sandbox') {
      throw new ForbiddenException('Sandbox signature unavailable in production');
    }
    return crypto
      .createHmac('sha256', config.razorpayKeySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
  }

  getHistory(userId: string) {
    const rows = this.dbService.db
      .prepare(
        `SELECT p.*, t.booking_code, t.pickup_address, t.drop_address
         FROM payments p
         LEFT JOIN trips t ON t.id = p.trip_id
         WHERE p.user_id = ?
         ORDER BY p.created_at DESC LIMIT 100`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    return {
      payments: rows.map((r) => ({
        id: r.id,
        tripId: r.trip_id,
        bookingCode: r.booking_code,
        pickupAddress: r.pickup_address,
        dropAddress: r.drop_address,
        amount: r.amount,
        currency: r.currency,
        method: r.method,
        provider: r.provider,
        providerOrderId: r.provider_order_id,
        providerPaymentId: r.provider_payment_id,
        status: r.status,
        failureReason: r.failure_reason,
        refundId: r.refund_id,
        refundStatus: r.refund_status,
        receiptNumber: r.receipt_number,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    };
  }

  getReceipt(userId: string, paymentId: string) {
    const row = this.dbService.db
      .prepare(
        `SELECT p.*, t.booking_code, t.pickup_address, t.drop_address,
                t.distance_km, t.duration_min, t.base_fare, t.distance_fare,
                t.time_fare, t.taxes, t.discount_amount, t.vehicle_category
         FROM payments p
         JOIN trips t ON t.id = p.trip_id
         WHERE p.id = ? AND p.user_id = ?`,
      )
      .get(paymentId, userId) as Record<string, unknown> | undefined;

    if (!row) throw new NotFoundException('Receipt not found');
    return {
      receiptNumber: row.receipt_number,
      paymentId: row.id,
      bookingCode: row.booking_code,
      vehicleCategory: row.vehicle_category,
      pickupAddress: row.pickup_address,
      dropAddress: row.drop_address,
      distanceKm: row.distance_km,
      durationMin: row.duration_min,
      fareBreakdown: {
        baseFare: row.base_fare,
        distanceFare: row.distance_fare,
        timeFare: row.time_fare,
        taxes: row.taxes,
        discountAmount: row.discount_amount,
        totalPaid: row.amount,
        currency: row.currency,
      },
      method: row.method,
      status: row.status,
      refundStatus: row.refund_status,
      issuedAt: row.updated_at,
    };
  }
}
