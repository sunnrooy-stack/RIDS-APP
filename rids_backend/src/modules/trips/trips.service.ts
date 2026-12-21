import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import {
  ACTIVE_TRIP_STATUSES,
  ALLOWED_TRIP_TRANSITIONS,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  TripStatus,
  VehicleCategory,
} from '../../common/enums';
import { estimateRouteDistanceAndDuration } from '../../common/geo.util';
import { loadConfig } from '../../config/env';
import { DriversService } from '../drivers/drivers.service';
import { DriverPortalService } from '../driver-portal/driver-portal.service';
import { OffersService } from '../offers/offers.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { CreateTripDto, EstimateTripDto } from './trips.dto';

interface RateCard {
  name: string;
  capacity: number;
  baseFare: number;
  perKm: number;
  perMin: number;
  minFare: number;
}

const RATE_CARDS: Record<VehicleCategory, RateCard> = {
  [VehicleCategory.BIKE]: {
    name: 'Bike',
    capacity: 1,
    baseFare: 20,
    perKm: 7.5,
    perMin: 1.0,
    minFare: 30,
  },
  [VehicleCategory.AUTO]: {
    name: 'Auto',
    capacity: 3,
    baseFare: 30,
    perKm: 12,
    perMin: 1.5,
    minFare: 45,
  },
  [VehicleCategory.MINI_CAB]: {
    name: 'Mini Cab',
    capacity: 4,
    baseFare: 50,
    perKm: 15,
    perMin: 2.0,
    minFare: 85,
  },
  [VehicleCategory.SEDAN]: {
    name: 'Sedan',
    capacity: 4,
    baseFare: 70,
    perKm: 18,
    perMin: 2.5,
    minFare: 120,
  },
  [VehicleCategory.SUV]: {
    name: 'SUV',
    capacity: 6,
    baseFare: 100,
    perKm: 24,
    perMin: 3.0,
    minFare: 180,
  },
};

@Injectable()
export class TripsService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly driversService: DriversService,
    private readonly offersService: OffersService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly moduleRef: ModuleRef,
  ) {}

  async estimate(userId: string, dto: EstimateTripDto) {
    const config = loadConfig();
    const route = await estimateRouteDistanceAndDuration(
      dto.pickup.lat,
      dto.pickup.lng,
      dto.drop.lat,
      dto.drop.lng,
      config.googleMapsApiKey,
    );

    const nearbyDrivers = this.driversService.getNearbyDrivers(
      dto.pickup.lat,
      dto.pickup.lng,
      5,
    );

    const vehicles = Object.values(VehicleCategory).map((category) => {
      const card = RATE_CARDS[category];
      const baseFare = card.baseFare;
      const distanceFare = Math.round(route.distanceKm * card.perKm * 100) / 100;
      const timeFare = Math.round(route.durationMin * card.perMin * 100) / 100;
      const rawSubTotal = Math.max(
        card.minFare,
        baseFare + distanceFare + timeFare,
      );
      const taxes = Math.round(rawSubTotal * 0.05 * 100) / 100; // 5% GST
      const preDiscountTotal = Math.round((rawSubTotal + taxes) * 100) / 100;

      let discountAmount = 0;
      let couponApplied: string | null = null;
      let couponError: string | null = null;

      if (dto.couponCode) {
        try {
          const applied = this.offersService.validateAndComputeDiscount(
            userId,
            dto.couponCode,
            preDiscountTotal,
            category,
          );
          discountAmount = applied.discountAmount;
          couponApplied = applied.code;
        } catch (err) {
          couponError = err instanceof Error ? err.message : 'Coupon invalid';
        }
      }

      const categoryDrivers = nearbyDrivers.filter(
        (d) => d.vehicleCategory === category,
      );

      return {
        vehicleCategory: category,
        serviceName: card.name,
        capacity: card.capacity,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        etaMinutes:
          categoryDrivers.length > 0 ? categoryDrivers[0].etaMinutes : null,
        availableDriverCount: categoryDrivers.length,
        fareBreakdown: {
          baseFare,
          distanceFare,
          timeFare,
          taxes,
          discountAmount,
          finalEstimatedFare: Math.max(
            0,
            Math.round((preDiscountTotal - discountAmount) * 100) / 100,
          ),
          currency: 'INR',
        },
        couponApplied,
        couponError,
      };
    });

    return {
      pickup: dto.pickup,
      drop: dto.drop,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      polyline: route.polyline ?? null,
      vehicles,
    };
  }

  async createTrip(userId: string, dto: CreateTripDto) {
    if (dto.idempotencyKey) {
      const existingByIdem = this.dbService.db
        .prepare('SELECT id FROM trips WHERE idempotency_key = ?')
        .get(dto.idempotencyKey) as { id: string } | undefined;
      if (existingByIdem) {
        return this.getTripById(userId, existingByIdem.id);
      }
    }

    const activeStatuses = Array.from(ACTIVE_TRIP_STATUSES);
    const placeholders = activeStatuses.map(() => '?').join(',');
    const activeTrip = this.dbService.db
      .prepare(
        `SELECT id, booking_code, status FROM trips
         WHERE customer_id = ? AND status IN (${placeholders})
         LIMIT 1`,
      )
      .get(userId, ...activeStatuses) as
      | { id: string; booking_code: string; status: string }
      | undefined;

    if (activeTrip) {
      throw new ConflictException(
        `You already have an active ride (${activeTrip.booking_code} - ${activeTrip.status})`,
      );
    }

    const estimateResult = await this.estimate(userId, {
      pickup: dto.pickup,
      drop: dto.drop,
      couponCode: dto.couponCode,
    });

    const selected = estimateResult.vehicles.find(
      (v) => v.vehicleCategory === dto.vehicleCategory,
    );
    if (!selected) {
      throw new BadRequestException('Invalid vehicle category');
    }
    if (dto.couponCode && selected.couponError) {
      throw new BadRequestException(selected.couponError);
    }

    const tripId = uuidv4();
    const bookingCode = `RIDS-${crypto.randomInt(100000, 999999)}`;
    const startOtp = crypto.randomInt(1000, 10000).toString();
    const shareToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO trips (
          id, booking_code, customer_id, vehicle_category, status,
          pickup_address, pickup_lat, pickup_lng,
          drop_address, drop_lat, drop_lng,
          distance_km, duration_min,
          base_fare, distance_fare, time_fare, taxes, discount_amount, coupon_code,
          estimated_fare, payment_method, payment_status,
          start_otp, share_token, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        tripId,
        bookingCode,
        userId,
        dto.vehicleCategory,
        TripStatus.SEARCHING_FOR_DRIVER,
        dto.pickup.address,
        dto.pickup.lat,
        dto.pickup.lng,
        dto.drop.address,
        dto.drop.lat,
        dto.drop.lng,
        selected.distanceKm,
        selected.durationMin,
        selected.fareBreakdown.baseFare,
        selected.fareBreakdown.distanceFare,
        selected.fareBreakdown.timeFare,
        selected.fareBreakdown.taxes,
        selected.fareBreakdown.discountAmount,
        selected.couponApplied,
        selected.fareBreakdown.finalEstimatedFare,
        dto.paymentMethod,
        PaymentStatus.PENDING,
        startOtp,
        shareToken,
        dto.idempotencyKey ?? null,
        now,
        now,
      );

    if (selected.couponApplied && selected.fareBreakdown.discountAmount > 0) {
      this.offersService.recordRedemption(
        userId,
        selected.couponApplied,
        tripId,
        selected.fareBreakdown.discountAmount,
      );
    }

    // Save drop location to recent places
    this.dbService.db
      .prepare(
        `INSERT INTO saved_places (id, user_id, label, place_type, address, lat, lng, created_at, updated_at)
         VALUES (?, ?, ?, 'RECENT', ?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        userId,
        dto.drop.address.split(',')[0].slice(0, 40),
        dto.drop.address,
        dto.drop.lat,
        dto.drop.lng,
        now,
        now,
      );

    const trip = this.getTripById(userId, tripId);

    this.realtimeGateway.emitDispatchRequest({
      tripId,
      bookingCode,
      vehicleCategory: dto.vehicleCategory,
      pickup: dto.pickup,
      drop: dto.drop,
      estimatedFare: selected.fareBreakdown.finalEstimatedFare,
    });

    await this.notificationsService.sendToUser(
      userId,
      'Booking Confirmed',
      `Searching for a ${RATE_CARDS[dto.vehicleCategory].name} driver for ${bookingCode}.`,
      NotificationType.BOOKING_CONFIRMED,
      { tripId, bookingCode },
    );

    try {
      const portalService = this.moduleRef.get(DriverPortalService, {
        strict: false,
      });
      await portalService.tryAutoAssignForTrip(tripId);
    } catch {
      // Optional auto-assign hook
    }

    return this.getTripById(userId, tripId);
  }

  getTripById(userId: string, tripId: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new NotFoundException('Trip not found');
    }
    if (row.customer_id !== userId) {
      throw new ForbiddenException('You do not have access to this trip');
    }
    return this.formatTrip(row);
  }

  getTripHistory(userId: string, tab?: string) {
    let statuses: TripStatus[] | null = null;
    if (tab === 'upcoming') {
      statuses = Array.from(ACTIVE_TRIP_STATUSES);
    } else if (tab === 'completed') {
      statuses = [TripStatus.TRIP_COMPLETED];
    } else if (tab === 'cancelled') {
      statuses = [TripStatus.TRIP_CANCELLED];
    }

    const sql = statuses
      ? `SELECT * FROM trips WHERE customer_id = ? AND status IN (${statuses.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 100`
      : 'SELECT * FROM trips WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100';

    const rows = (statuses
      ? this.dbService.db.prepare(sql).all(userId, ...statuses)
      : this.dbService.db.prepare(sql).all(userId)) as Array<
      Record<string, unknown>
    >;

    return {
      trips: rows.map((r) => this.formatTrip(r)),
    };
  }

  async cancelTrip(userId: string, tripId: string, reason?: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new NotFoundException('Trip not found');
    }
    if (row.customer_id !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const currentStatus = row.status as TripStatus;
    if (!ALLOWED_TRIP_TRANSITIONS[currentStatus].includes(TripStatus.TRIP_CANCELLED)) {
      throw new ConflictException(
        `Trip cannot be cancelled in state ${currentStatus}`,
      );
    }

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `UPDATE trips
         SET status = ?, cancellation_reason = ?, cancelled_by = 'CUSTOMER', cancelled_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        TripStatus.TRIP_CANCELLED,
        reason ?? 'Cancelled by customer',
        now,
        now,
        tripId,
      );

    if (row.driver_id) {
      this.dbService.db
        .prepare('UPDATE drivers SET is_available = 1, updated_at = ? WHERE id = ?')
        .run(now, row.driver_id as string);
    }

    // Mark any captured prepaid payment as REFUND_PENDING
    const capturedPayment = this.dbService.db
      .prepare(
        "SELECT id FROM payments WHERE trip_id = ? AND status = 'CAPTURED'",
      )
      .get(tripId) as { id: string } | undefined;

    if (capturedPayment) {
      this.dbService.db
        .prepare(
          "UPDATE payments SET status = 'REFUND_PENDING', refund_status = 'INITIATED', updated_at = ? WHERE id = ?",
        )
        .run(now, capturedPayment.id);
      this.dbService.db
        .prepare("UPDATE trips SET payment_status = 'REFUND_PENDING' WHERE id = ?")
        .run(tripId);
    }

    const updated = this.formatTrip(
      this.dbService.db
        .prepare('SELECT * FROM trips WHERE id = ?')
        .get(tripId) as Record<string, unknown>,
    );

    this.realtimeGateway.emitTripUpdated(tripId, userId, updated);
    if (row.driver_id) {
      this.realtimeGateway.emitDriverTripUpdated(
        row.driver_id as string,
        updated,
      );
    }
    await this.notificationsService.sendToUser(
      userId,
      'Ride Cancelled',
      `Your booking ${row.booking_code as string} has been cancelled.`,
      NotificationType.TRIP_CANCELLED,
      { tripId },
    );

    return updated;
  }

  async driverAcceptTrip(tripId: string, driverId: string) {
    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;
    if (!trip) throw new NotFoundException('Trip not found');

    if (trip.status !== TripStatus.SEARCHING_FOR_DRIVER) {
      throw new ConflictException(
        `Trip is no longer searching (current: ${trip.status as string})`,
      );
    }

    const driver = this.driversService.getDriverById(driverId);
    if (!driver) {
      throw new NotFoundException('Driver not registered');
    }

    const now = new Date().toISOString();
    const etaMinutes = 4;
    this.dbService.db
      .prepare(
        `UPDATE trips SET driver_id = ?, status = ?, eta_minutes = ?, updated_at = ? WHERE id = ?`,
      )
      .run(driverId, TripStatus.DRIVER_ASSIGNED, etaMinutes, now, tripId);

    this.dbService.db
      .prepare('UPDATE drivers SET is_available = 0, updated_at = ? WHERE id = ?')
      .run(now, driverId);

    const updated = this.formatTrip(
      this.dbService.db
        .prepare('SELECT * FROM trips WHERE id = ?')
        .get(tripId) as Record<string, unknown>,
    );

    this.realtimeGateway.emitDriverAssigned(
      tripId,
      trip.customer_id as string,
      updated,
    );
    this.realtimeGateway.emitTripUpdated(
      tripId,
      trip.customer_id as string,
      updated,
    );

    await this.notificationsService.sendToUser(
      trip.customer_id as string,
      'Driver Assigned',
      `${driver.fullName as string} (${driver.registrationNumber as string}) is on the way.`,
      NotificationType.DRIVER_ASSIGNED,
      { tripId },
    );

    return updated;
  }

  async driverTransitionStatus(
    tripId: string,
    driverId: string,
    nextStatus: TripStatus,
    startOtp?: string,
  ) {
    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;

    if (!trip) throw new NotFoundException('Trip not found');
    if (trip.driver_id !== driverId) {
      throw new ForbiddenException('Driver is not assigned to this trip');
    }

    const currentStatus = trip.status as TripStatus;
    const allowed = ALLOWED_TRIP_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new ConflictException(
        `Invalid trip state transition from ${currentStatus} to ${nextStatus}`,
      );
    }

    if (
      nextStatus === TripStatus.TRIP_STARTED &&
      startOtp &&
      startOtp !== trip.start_otp
    ) {
      throw new BadRequestException('Invalid trip start OTP');
    }

    const now = new Date().toISOString();
    let startedAt = trip.started_at as string | null;
    let completedAt = trip.completed_at as string | null;
    let cancelledAt = trip.cancelled_at as string | null;
    let finalFare = trip.final_fare as number | null;
    let paymentStatus = trip.payment_status as string;

    if (nextStatus === TripStatus.TRIP_STARTED) {
      startedAt = now;
    }
    if (nextStatus === TripStatus.TRIP_COMPLETED) {
      completedAt = now;
      finalFare = Number(trip.estimated_fare);
      if (trip.payment_method === PaymentMethod.CASH) {
        paymentStatus = PaymentStatus.CAPTURED;
      }
      this.dbService.db
        .prepare('UPDATE drivers SET is_available = 1, updated_at = ? WHERE id = ?')
        .run(now, driverId);

      // Credit any pending referral reward on first completed ride
      this.dbService.db
        .prepare(
          `UPDATE referral_rewards SET status = 'CREDITED'
           WHERE referred_user_id = ? AND status = 'PENDING_FIRST_RIDE'`,
        )
        .run(trip.customer_id as string);
    }
    if (nextStatus === TripStatus.TRIP_CANCELLED) {
      cancelledAt = now;
      this.dbService.db
        .prepare('UPDATE drivers SET is_available = 1, updated_at = ? WHERE id = ?')
        .run(now, driverId);
    }

    this.dbService.db
      .prepare(
        `UPDATE trips
         SET status = ?, started_at = ?, completed_at = ?, cancelled_at = ?,
             final_fare = ?, payment_status = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextStatus,
        startedAt,
        completedAt,
        cancelledAt,
        finalFare,
        paymentStatus,
        now,
        tripId,
      );

    const updated = this.formatTrip(
      this.dbService.db
        .prepare('SELECT * FROM trips WHERE id = ?')
        .get(tripId) as Record<string, unknown>,
    );

    this.realtimeGateway.emitTripUpdated(
      tripId,
      trip.customer_id as string,
      updated,
    );

    const notifMap: Partial<Record<TripStatus, [string, string, NotificationType]>> = {
      [TripStatus.DRIVER_ARRIVING]: [
        'Driver Approaching',
        'Your RIDS driver is approaching your pickup point.',
        NotificationType.DRIVER_APPROACHING,
      ],
      [TripStatus.DRIVER_REACHED_PICKUP]: [
        'Driver Arrived',
        `Your driver has reached pickup. Share OTP ${trip.start_otp as string} to start.`,
        NotificationType.DRIVER_ARRIVED,
      ],
      [TripStatus.TRIP_STARTED]: [
        'Trip Started',
        'Have a safe journey with RIDS!',
        NotificationType.TRIP_STARTED,
      ],
      [TripStatus.TRIP_COMPLETED]: [
        'Trip Completed',
        `Total fare ₹${finalFare ?? trip.estimated_fare}. Thank you for riding with RIDS!`,
        NotificationType.TRIP_COMPLETED,
      ],
      [TripStatus.TRIP_CANCELLED]: [
        'Trip Cancelled',
        'Your ride was cancelled by the driver.',
        NotificationType.TRIP_CANCELLED,
      ],
    };

    const notif = notifMap[nextStatus];
    if (notif) {
      await this.notificationsService.sendToUser(
        trip.customer_id as string,
        notif[0],
        notif[1],
        notif[2],
        { tripId },
      );
    }

    return updated;
  }

  formatTrip(row: Record<string, unknown>) {
    const driver = row.driver_id
      ? this.driversService.getDriverById(row.driver_id as string)
      : null;

    const rating = this.dbService.db
      .prepare('SELECT stars, review_text FROM ratings WHERE trip_id = ?')
      .get(row.id as string) as
      | { stars: number; review_text: string | null }
      | undefined;

    const messages = this.dbService.db
      .prepare(
        'SELECT id, sender_role, sender_id, message, created_at FROM trip_messages WHERE trip_id = ? ORDER BY created_at ASC',
      )
      .all(row.id as string) as Array<Record<string, unknown>>;

    return {
      id: row.id,
      bookingCode: row.booking_code,
      customerId: row.customer_id,
      vehicleCategory: row.vehicle_category,
      status: row.status,
      pickup: {
        address: row.pickup_address,
        lat: row.pickup_lat,
        lng: row.pickup_lng,
      },
      drop: {
        address: row.drop_address,
        lat: row.drop_lat,
        lng: row.drop_lng,
      },
      distanceKm: row.distance_km,
      durationMin: row.duration_min,
      fareBreakdown: {
        baseFare: row.base_fare,
        distanceFare: row.distance_fare,
        timeFare: row.time_fare,
        taxes: row.taxes,
        discountAmount: row.discount_amount,
        couponCode: row.coupon_code,
        estimatedFare: row.estimated_fare,
        finalFare: row.final_fare ?? row.estimated_fare,
        currency: 'INR',
      },
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      startOtp: row.start_otp,
      shareToken: row.share_token,
      etaMinutes: row.eta_minutes,
      cancellationReason: row.cancellation_reason,
      driver,
      rating: rating
        ? { stars: rating.stars, reviewText: rating.review_text }
        : null,
      messages: messages.map((m) => ({
        id: m.id,
        senderRole: m.sender_role,
        senderId: m.sender_id,
        message: m.message,
        createdAt: m.created_at,
      })),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      cancelledAt: row.cancelled_at,
    };
  }
}
