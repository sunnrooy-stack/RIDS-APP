import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { loadConfig } from '../../config/env';

@Injectable()
export class SubscriptionsService {
  constructor(private readonly dbService: DatabaseService) {}

  getPlansAndStatus(driverId: string) {
    const plans = this.dbService.db
      .prepare('SELECT * FROM subscription_plans WHERE active = 1 ORDER BY price_inr ASC')
      .all() as Array<Record<string, unknown>>;

    const active = this.getActiveSubscription(driverId);

    const history = this.dbService.db
      .prepare(
        `SELECT s.*, p.name as plan_name
         FROM driver_subscriptions s
         JOIN subscription_plans p ON p.code = s.plan_code
         WHERE s.driver_id = ?
         ORDER BY s.created_at DESC LIMIT 30`,
      )
      .all(driverId) as Array<Record<string, unknown>>;

    return {
      plans: plans.map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
        priceInr: Number(p.price_inr),
        durationDays: Number(p.duration_days),
        platformFeePercent: Number(p.platform_fee_percent),
        features: JSON.parse(p.features_json as string),
      })),
      activeSubscription: active,
      history: history.map((h) => ({
        id: h.id,
        planCode: h.plan_code,
        planName: h.plan_name,
        amountInr: Number(h.amount_inr),
        status: h.status,
        paymentMethod: h.payment_method,
        startsAt: h.starts_at,
        expiresAt: h.expires_at,
        createdAt: h.created_at,
      })),
    };
  }

  getActiveSubscription(driverId: string) {
    const nowIso = new Date().toISOString();
    const row = this.dbService.db
      .prepare(
        `SELECT s.*, p.name as plan_name, p.platform_fee_percent
         FROM driver_subscriptions s
         JOIN subscription_plans p ON p.code = s.plan_code
         WHERE s.driver_id = ? AND s.status = 'ACTIVE' AND s.expires_at > ?
         ORDER BY s.expires_at DESC LIMIT 1`,
      )
      .get(driverId, nowIso) as Record<string, unknown> | undefined;

    if (!row) {
      return {
        planCode: 'FREE',
        planName: 'Free Plan',
        platformFeePercent: 15,
        status: 'ACTIVE',
        expiresAt: null,
      };
    }

    return {
      id: row.id,
      planCode: row.plan_code,
      planName: row.plan_name,
      platformFeePercent: Number(row.platform_fee_percent),
      status: row.status,
      startsAt: row.starts_at,
      expiresAt: row.expires_at,
    };
  }

  async subscribe(
    driverId: string,
    planCode: string,
    paymentMethod: string,
    consentAccepted: boolean,
  ) {
    if (!consentAccepted) {
      throw new BadRequestException(
        'Explicit driver consent is required before activating or charging any subscription plan.',
      );
    }

    const plan = this.dbService.db
      .prepare('SELECT * FROM subscription_plans WHERE code = ? AND active = 1')
      .get(planCode) as Record<string, unknown> | undefined;

    if (!plan) {
      throw new NotFoundException(`Subscription plan "${planCode}" not found`);
    }

    const priceInr = Number(plan.price_inr);
    const durationDays = Number(plan.duration_days);
    const subId = uuidv4();
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresIso = new Date(
      now.getTime() + durationDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    if (priceInr === 0) {
      this.dbService.db
        .prepare(
          "UPDATE driver_subscriptions SET status = 'SUPERSEDED', updated_at = ? WHERE driver_id = ? AND status = 'ACTIVE'",
        )
        .run(nowIso, driverId);

      this.dbService.db
        .prepare(
          `INSERT INTO driver_subscriptions (
            id, driver_id, plan_code, amount_inr, status, payment_method,
            consent_accepted, starts_at, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, 0, 'ACTIVE', 'FREE', 1, ?, ?, ?, ?)`,
        )
        .run(subId, driverId, planCode, nowIso, expiresIso, nowIso, nowIso);

      return {
        subscriptionId: subId,
        planCode,
        amountInr: 0,
        status: 'ACTIVE',
        requiresPayment: false,
        expiresAt: expiresIso,
      };
    }

    const config = loadConfig();
    let providerOrderId = `order_sub_${crypto.randomBytes(8).toString('hex')}`;
    let provider = 'sandbox';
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
          amount: Math.round(priceInr * 100),
          currency: 'INR',
          receipt: `SUB-${subId.slice(0, 8)}`,
          notes: { driverId, planCode },
        }),
      });
      if (!res.ok) {
        throw new BadRequestException(
          'Unable to create Razorpay subscription order',
        );
      }
      const orderData = (await res.json()) as { id: string };
      providerOrderId = orderData.id;
      provider = 'razorpay';
      gatewayKeyId = config.razorpayKeyId;
    }

    this.dbService.db
      .prepare(
        `INSERT INTO driver_subscriptions (
          id, driver_id, plan_code, amount_inr, status, payment_method,
          provider_order_id, consent_accepted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'PENDING_PAYMENT', ?, ?, 1, ?, ?)`,
      )
      .run(
        subId,
        driverId,
        planCode,
        priceInr,
        paymentMethod,
        providerOrderId,
        nowIso,
        nowIso,
      );

    return {
      subscriptionId: subId,
      planCode,
      planName: plan.name,
      amountInr: priceInr,
      amountPaise: Math.round(priceInr * 100),
      status: 'PENDING_PAYMENT',
      requiresPayment: true,
      provider,
      gatewayKeyId,
      providerOrderId,
    };
  }

  verifySubscriptionPayment(
    driverId: string,
    subscriptionId: string,
    providerOrderId: string,
    providerPaymentId?: string,
    signature?: string,
    simulateFailure?: boolean,
  ) {
    const sub = this.dbService.db
      .prepare(
        `SELECT s.*, p.duration_days, p.name as plan_name
         FROM driver_subscriptions s
         JOIN subscription_plans p ON p.code = s.plan_code
         WHERE s.id = ? AND s.driver_id = ?`,
      )
      .get(subscriptionId, driverId) as Record<string, unknown> | undefined;

    if (!sub) throw new NotFoundException('Subscription order not found');
    if (sub.provider_order_id !== providerOrderId) {
      throw new BadRequestException('Order ID mismatch');
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (simulateFailure) {
      this.dbService.db
        .prepare(
          "UPDATE driver_subscriptions SET status = 'FAILED', updated_at = ? WHERE id = ?",
        )
        .run(nowIso, subscriptionId);
      return { verified: false, status: 'FAILED' };
    }

    if (!providerPaymentId || !signature) {
      throw new BadRequestException('Missing payment verification signature');
    }

    const config = loadConfig();
    const expectedSig = crypto
      .createHmac('sha256', config.razorpayKeySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest('hex');

    const matches =
      signature.length === expectedSig.length &&
      crypto.timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSig, 'utf8'),
      );

    if (!matches) {
      this.dbService.db
        .prepare(
          "UPDATE driver_subscriptions SET status = 'FAILED', updated_at = ? WHERE id = ?",
        )
        .run(nowIso, subscriptionId);
      throw new BadRequestException('Subscription payment signature invalid');
    }

    const expiresIso = new Date(
      now.getTime() + Number(sub.duration_days) * 24 * 60 * 60 * 1000,
    ).toISOString();

    this.dbService.db
      .prepare(
        "UPDATE driver_subscriptions SET status = 'SUPERSEDED', updated_at = ? WHERE driver_id = ? AND status = 'ACTIVE'",
      )
      .run(nowIso, driverId);

    this.dbService.db
      .prepare(
        `UPDATE driver_subscriptions
         SET status = 'ACTIVE', provider_payment_id = ?, starts_at = ?, expires_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(providerPaymentId, nowIso, expiresIso, nowIso, subscriptionId);

    // Record in driver wallet financial ledger
    this.dbService.db
      .prepare(
        `INSERT INTO driver_wallet_txns (id, driver_id, subscription_id, txn_type, direction, amount, description, status, created_at)
         VALUES (?, ?, ?, 'SUBSCRIPTION_PAYMENT', 'DEBIT', ?, ?, 'COMPLETED', ?)`,
      )
      .run(
        uuidv4(),
        driverId,
        subscriptionId,
        Number(sub.amount_inr),
        `RIDS Captain ${sub.plan_name as string} subscription`,
        nowIso,
      );

    this.dbService.db
      .prepare(
        `INSERT INTO driver_notifications (id, driver_id, title, body, type, is_read, created_at)
         VALUES (?, ?, ?, ?, 'SUBSCRIPTION', 0, ?)`,
      )
      .run(
        uuidv4(),
        driverId,
        'Subscription Activated',
        `${sub.plan_name as string} is now active until ${expiresIso.slice(0, 10)}.`,
        nowIso,
      );

    return {
      verified: true,
      status: 'ACTIVE',
      planCode: sub.plan_code,
      expiresAt: expiresIso,
    };
  }
}
