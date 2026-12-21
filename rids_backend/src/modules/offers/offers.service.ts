import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { VehicleCategory } from '../../common/enums';

export interface CouponValidationResult {
  code: string;
  title: string;
  discountAmount: number;
  finalFare: number;
}

@Injectable()
export class OffersService {
  constructor(private readonly dbService: DatabaseService) {}

  listOffers(userId: string) {
    const nowIso = new Date().toISOString();
    const coupons = this.dbService.db
      .prepare(
        `SELECT code, title, description, discount_type, discount_value, max_discount,
                min_booking_amount, vehicle_categories, expires_at, max_uses_per_user
         FROM coupons WHERE active = 1 AND expires_at > ? ORDER BY min_booking_amount ASC`,
      )
      .all(nowIso) as Array<Record<string, unknown>>;

    const user = this.dbService.db
      .prepare('SELECT referral_code FROM users WHERE id = ?')
      .get(userId) as { referral_code: string } | undefined;

    const rewards = this.dbService.db
      .prepare(
        `SELECT r.id, r.reward_amount, r.status, r.created_at, u.full_name as friend_name
         FROM referral_rewards r
         LEFT JOIN users u ON u.id = r.referred_user_id
         WHERE r.referrer_user_id = ?
         ORDER BY r.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    const totalEarned = rewards
      .filter((r) => r.status === 'CREDITED')
      .reduce((acc, r) => acc + Number(r.reward_amount ?? 0), 0);

    return {
      coupons: coupons.map((c) => ({
        code: c.code,
        title: c.title,
        description: c.description,
        discountType: c.discount_type,
        discountValue: c.discount_value,
        maxDiscount: c.max_discount,
        minBookingAmount: c.min_booking_amount,
        vehicleCategories: c.vehicle_categories
          ? JSON.parse(c.vehicle_categories as string)
          : null,
        expiresAt: c.expires_at,
      })),
      referral: {
        referralCode: user?.referral_code ?? '',
        shareLink: `https://rids.in/invite/${user?.referral_code ?? ''}`,
        rewardPerReferral: 50,
        totalInvited: rewards.length,
        totalEarned,
        rewards: rewards.map((r) => ({
          id: r.id,
          friendName: r.friend_name ?? 'RIDS Rider',
          rewardAmount: r.reward_amount,
          status: r.status,
          createdAt: r.created_at,
        })),
      },
    };
  }

  validateAndComputeDiscount(
    userId: string,
    codeRaw: string,
    fareAmount: number,
    vehicleCategory?: VehicleCategory,
  ): CouponValidationResult {
    const code = codeRaw.trim().toUpperCase();
    const coupon = this.dbService.db
      .prepare('SELECT * FROM coupons WHERE code = ? AND active = 1')
      .get(code) as Record<string, unknown> | undefined;

    if (!coupon) {
      throw new NotFoundException(`Coupon "${code}" not found or inactive`);
    }
    if (new Date(coupon.expires_at as string).getTime() < Date.now()) {
      throw new BadRequestException(`Coupon "${code}" has expired`);
    }

    const minAmount = Number(coupon.min_booking_amount ?? 0);
    if (fareAmount < minAmount) {
      throw new BadRequestException(
        `Minimum booking amount of ₹${minAmount} required for "${code}"`,
      );
    }

    if (coupon.vehicle_categories && vehicleCategory) {
      const allowed = JSON.parse(
        coupon.vehicle_categories as string,
      ) as string[];
      if (!allowed.includes(vehicleCategory)) {
        throw new BadRequestException(
          `Coupon "${code}" is only valid for ${allowed.join(', ')}`,
        );
      }
    }

    const uses = this.dbService.db
      .prepare(
        'SELECT COUNT(*) as cnt FROM coupon_redemptions WHERE coupon_code = ? AND user_id = ?',
      )
      .get(code, userId) as { cnt: number };

    if (uses.cnt >= Number(coupon.max_uses_per_user ?? 1)) {
      throw new BadRequestException(
        `You have already reached the usage limit for "${code}"`,
      );
    }

    let discount = 0;
    if (coupon.discount_type === 'PERCENTAGE') {
      discount = (fareAmount * Number(coupon.discount_value)) / 100;
    } else {
      discount = Number(coupon.discount_value);
    }
    discount = Math.min(discount, Number(coupon.max_discount), fareAmount);
    discount = Math.round(discount * 100) / 100;

    return {
      code,
      title: coupon.title as string,
      discountAmount: discount,
      finalFare: Math.max(0, Math.round((fareAmount - discount) * 100) / 100),
    };
  }

  recordRedemption(
    userId: string,
    code: string,
    tripId: string,
    discountAmount: number,
  ): void {
    this.dbService.db
      .prepare(
        `INSERT INTO coupon_redemptions (id, coupon_code, user_id, trip_id, discount_amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        code,
        userId,
        tripId,
        discountAmount,
        new Date().toISOString(),
      );
  }
}
