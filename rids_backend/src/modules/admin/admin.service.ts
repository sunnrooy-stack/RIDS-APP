import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import {
  ACTIVE_TRIP_STATUSES,
  NotificationType,
  PaymentStatus,
  TripStatus,
} from '../../common/enums';
import { DatabaseService } from '../../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DriverPortalService } from '../driver-portal/driver-portal.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import {
  CreateAdminUserDto,
  CreateAnnouncementDto,
  CreateComplianceDto,
  UpdateAdminUserDto,
  UpsertCityDto,
  UpsertCouponDto,
  UpsertFareConfigDto,
  UpsertSubscriptionPlanDto,
  VerifyDriverAdminDto,
} from './admin.dto';
import { AuthenticatedAdmin } from './admin.guard';
import {
  AdminRole,
  ROLE_DEFAULT_PERMISSIONS,
  hashPassword,
  maskEmail,
  maskPhone,
} from './admin.rbac';

@Injectable()
export class AdminService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly driverPortalService: DriverPortalService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  private logAudit(
    admin: AuthenticatedAdmin,
    action: string,
    targetType: string,
    targetId?: string | null,
    reason?: string | null,
    changes?: unknown,
  ): void {
    this.dbService.db
      .prepare(
        `INSERT INTO admin_audit_logs (
          id, admin_id, admin_email, admin_role, action, target_type, target_id, reason, changes_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        admin.adminId,
        admin.email,
        admin.role,
        action,
        targetType,
        targetId ?? null,
        reason ?? null,
        changes ? JSON.stringify(changes) : null,
        new Date().toISOString(),
      );
  }

  private resolveDateBounds(range?: string, from?: string, to?: string) {
    const now = new Date();
    let startIso: string | null = null;
    let endIso: string | null = null;

    if (range === 'today') {
      startIso = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
    } else if (range === 'yesterday') {
      const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const day = y.toISOString().slice(0, 10);
      startIso = `${day}T00:00:00.000Z`;
      endIso = `${day}T23:59:59.999Z`;
    } else if (range === '7d') {
      startIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    } else if (range === '30d') {
      startIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    } else if (range === '90d') {
      startIso = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    } else if (range === 'custom' && from) {
      startIso = new Date(from).toISOString();
      if (to) endIso = new Date(to).toISOString();
    }
    return { startIso, endIso };
  }

  private effectiveCity(admin: AuthenticatedAdmin, requestedCity?: string) {
    if (admin.role === AdminRole.CITY_ADMIN && admin.assignedCity) {
      return admin.assignedCity;
    }
    return requestedCity && requestedCity !== 'ALL' ? requestedCity : null;
  }

  getDashboard(
    admin: AuthenticatedAdmin,
    range?: string,
    cityParam?: string,
    from?: string,
    to?: string,
  ) {
    const city = this.effectiveCity(admin, cityParam);
    const { startIso, endIso } = this.resolveDateBounds(range, from, to);

    const users = this.dbService.db
      .prepare('SELECT id, created_at FROM users')
      .all() as Array<{ id: string; created_at: string }>;

    const drivers = (city
      ? this.dbService.db
          .prepare('SELECT * FROM drivers WHERE LOWER(working_city) = LOWER(?)')
          .all(city)
      : this.dbService.db.prepare('SELECT * FROM drivers').all()) as Array<
      Record<string, unknown>
    >;

    const trips = this.dbService.db
      .prepare(
        `SELECT t.*, d.working_city as driver_city
         FROM trips t LEFT JOIN drivers d ON d.id = t.driver_id
         ORDER BY t.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const filteredTrips = trips.filter((t) => {
      if (city) {
        const pickupMatch = (t.pickup_address as string)
          .toLowerCase()
          .includes(city.toLowerCase());
        const driverCityMatch =
          ((t.driver_city as string) ?? '').toLowerCase() ===
          city.toLowerCase();
        if (!pickupMatch && !driverCityMatch) return false;
      }
      const created = t.created_at as string;
      if (startIso && created < startIso) return false;
      if (endIso && created > endIso) return false;
      return true;
    });

    const payments = this.dbService.db
      .prepare('SELECT * FROM payments ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;

    const filteredPayments = payments.filter((p) => {
      const c = p.created_at as string;
      if (startIso && c < startIso) return false;
      if (endIso && c > endIso) return false;
      return true;
    });

    const subs = this.dbService.db
      .prepare("SELECT * FROM driver_subscriptions WHERE status = 'ACTIVE'")
      .all() as Array<Record<string, unknown>>;

    const walletPlatformFees = (
      this.dbService.db
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) as total FROM driver_wallet_txns WHERE txn_type = 'PLATFORM_FEE'",
        )
        .get() as { total: number }
    ).total;

    const completedTrips = filteredTrips.filter(
      (t) => t.status === TripStatus.TRIP_COMPLETED,
    );
    const activeTrips = filteredTrips.filter((t) =>
      ACTIVE_TRIP_STATUSES.has(t.status as TripStatus),
    );
    const cancelledTrips = filteredTrips.filter(
      (t) => t.status === TripStatus.TRIP_CANCELLED,
    );

    const grossBookingValue = completedTrips.reduce(
      (acc, t) => acc + Number(t.final_fare ?? t.estimated_fare ?? 0),
      0,
    );
    const subscriptionRevenue = subs.reduce(
      (acc, s) => acc + Number(s.amount_inr ?? 0),
      0,
    );
    const refundAmount = filteredPayments
      .filter(
        (p) => p.status === 'REFUNDED' || p.status === 'REFUND_PENDING',
      )
      .reduce((acc, p) => acc + Number(p.amount ?? 0), 0);

    const bikeCount = filteredTrips.filter(
      (t) => t.vehicle_category === 'BIKE',
    ).length;
    const autoCount = filteredTrips.filter(
      (t) => t.vehicle_category === 'AUTO',
    ).length;
    const cabCount = filteredTrips.filter((t) =>
      ['MINI_CAB', 'SEDAN', 'SUV'].includes(t.vehicle_category as string),
    ).length;

    // 7-day time series for charts
    const chartSeries: Array<{
      date: string;
      bookings: number;
      revenue: number;
      customers: number;
      drivers: number;
    }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const dayTrips = filteredTrips.filter((t) =>
        (t.created_at as string).startsWith(d),
      );
      const dayRev = dayTrips
        .filter((t) => t.status === TripStatus.TRIP_COMPLETED)
        .reduce((acc, t) => acc + Number(t.final_fare ?? t.estimated_fare ?? 0), 0);
      chartSeries.push({
        date: d,
        bookings: dayTrips.length,
        revenue: Math.round(dayRev * 100) / 100,
        customers: users.filter((u) => u.created_at.startsWith(d)).length,
        drivers: drivers.filter((dr) =>
          (dr.created_at as string).startsWith(d),
        ).length,
      });
    }

    const alerts = this.dbService.db
      .prepare(
        `SELECT id, 'SOS' as kind, notes as message, status, created_at FROM sos_alerts
         UNION ALL
         SELECT id, 'TICKET' as kind, subject as message, status, created_at FROM support_tickets
         ORDER BY created_at DESC LIMIT 8`,
      )
      .all();

    return {
      kpis: {
        totalCustomers: users.length,
        totalDrivers: drivers.length,
        onlineDrivers: drivers.filter((d) => d.is_online === 1).length,
        offlineDrivers: drivers.filter((d) => d.is_online !== 1).length,
        pendingDriverApprovals: drivers.filter(
          (d) => d.verification_status === 'PENDING',
        ).length,
        activeRides: activeTrips.length,
        completedRides: completedTrips.length,
        cancelledRides: cancelledTrips.length,
        totalBikeBookings: bikeCount,
        totalAutoBookings: autoCount,
        totalCabBookings: cabCount,
        grossBookingValue: Math.round(grossBookingValue * 100) / 100,
        platformRevenue: Math.round(walletPlatformFees * 100) / 100,
        subscriptionRevenue: Math.round(subscriptionRevenue * 100) / 100,
        refundAmount: Math.round(refundAmount * 100) / 100,
      },
      vehicleBreakdown: [
        { name: 'Bike', value: bikeCount },
        { name: 'Auto', value: autoCount },
        { name: 'Cab (Mini/Sedan/SUV)', value: cabCount },
      ],
      chartSeries,
      latestBookings: filteredTrips.slice(0, 8).map((t) => ({
        id: t.id,
        bookingCode: t.booking_code,
        vehicleCategory: t.vehicle_category,
        status: t.status,
        estimatedFare: Number(t.final_fare ?? t.estimated_fare),
        pickupAddress: t.pickup_address,
        dropAddress: t.drop_address,
        createdAt: t.created_at,
      })),
      recentTransactions: filteredPayments.slice(0, 8).map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        method: p.method,
        status: p.status,
        createdAt: p.created_at,
      })),
      recentAlerts: alerts,
      cityFilter: city ?? 'ALL',
    };
  }

  getLiveMonitoring(
    admin: AuthenticatedAdmin,
    query?: {
      vehicleCategory?: string;
      status?: string;
      online?: string;
      search?: string;
    },
  ) {
    const city = this.effectiveCity(admin);
    const drivers = (city
      ? this.dbService.db
          .prepare('SELECT * FROM drivers WHERE LOWER(working_city) = LOWER(?)')
          .all(city)
      : this.dbService.db.prepare('SELECT * FROM drivers').all()) as Array<
      Record<string, unknown>
    >;

    const settings = this.getSettings().settings as Record<string, unknown>;
    const staleThresholdSec = Math.max(
      30,
      Number(settings.staleLocationThresholdSec ?? 90),
    );
    const nowMs = Date.now();

    const trips = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, d.full_name as driver_name,
                d.registration_number, d.working_city as driver_city
         FROM trips t
         JOIN users u ON u.id = t.customer_id
         LEFT JOIN drivers d ON d.id = t.driver_id
         ORDER BY t.created_at DESC LIMIT 100`,
      )
      .all() as Array<Record<string, unknown>>;

    const activeTripByDriver = new Map<
      string,
      { id: string; bookingCode: string; status: string }
    >();
    for (const t of trips) {
      if (
        t.driver_id &&
        ACTIVE_TRIP_STATUSES.has(t.status as TripStatus) &&
        !activeTripByDriver.has(t.driver_id as string)
      ) {
        activeTripByDriver.set(t.driver_id as string, {
          id: t.id as string,
          bookingCode: t.booking_code as string,
          status: t.status as string,
        });
      }
    }

    const filteredDrivers = drivers
      .filter((d) => {
        if (query?.vehicleCategory && query.vehicleCategory !== 'ALL') {
          if (query.vehicleCategory === 'CAB') {
            if (!['MINI_CAB', 'SEDAN', 'SUV'].includes(d.vehicle_category as string)) {
              return false;
            }
          } else if (d.vehicle_category !== query.vehicleCategory) {
            return false;
          }
        }
        if (query?.online === 'true' && d.is_online !== 1) return false;
        if (query?.online === 'false' && d.is_online === 1) return false;
        if (query?.search) {
          const s = query.search.toLowerCase();
          const hit =
            (d.full_name as string).toLowerCase().includes(s) ||
            (d.registration_number as string).toLowerCase().includes(s) ||
            (d.id as string).toLowerCase().includes(s);
          if (!hit) return false;
        }
        return true;
      })
      .map((d) => {
        const lastLocationAt = (d.last_location_at as string | null) ?? null;
        const lastMs = lastLocationAt ? new Date(lastLocationAt).getTime() : NaN;
        const locationAgeSec = Number.isFinite(lastMs)
          ? Math.max(0, Math.floor((nowMs - lastMs) / 1000))
          : null;
        const isOnline = d.is_online === 1;
        const isLocationStale =
          isOnline &&
          (d.current_lat == null ||
            d.current_lng == null ||
            locationAgeSec == null ||
            locationAgeSec > staleThresholdSec);
        const active = activeTripByDriver.get(d.id as string) ?? null;

        return {
          id: d.id,
          fullName: d.full_name,
          vehicleCategory: d.vehicle_category,
          vehicleModel: d.vehicle_model,
          registrationNumber: d.registration_number,
          workingCity: d.working_city,
          isOnline,
          isAvailable: d.is_available === 1,
          lat: d.current_lat,
          lng: d.current_lng,
          heading: Number(d.heading ?? 0),
          accuracy:
            d.accuracy_meters != null ? Number(d.accuracy_meters) : null,
          speed: d.speed_mps != null ? Number(d.speed_mps) : null,
          locationRecordedAt: (d.location_recorded_at as string | null) ?? null,
          lastLocationAt,
          locationAgeSec,
          isLocationStale,
          activeTripId: active?.id ?? null,
          activeBookingCode: active?.bookingCode ?? null,
        };
      });

    const filteredTrips = trips
      .filter((t) => {
        if (city && (t.driver_city as string | null) && (t.driver_city as string).toLowerCase() !== city.toLowerCase()) {
          return false;
        }
        if (query?.status && query.status !== 'ALL') {
          if (query.status === 'ACTIVE') {
            if (!ACTIVE_TRIP_STATUSES.has(t.status as TripStatus)) return false;
          } else if (t.status !== query.status) {
            return false;
          }
        }
        if (query?.vehicleCategory && query.vehicleCategory !== 'ALL') {
          if (query.vehicleCategory === 'CAB') {
            if (!['MINI_CAB', 'SEDAN', 'SUV'].includes(t.vehicle_category as string)) {
              return false;
            }
          } else if (t.vehicle_category !== query.vehicleCategory) {
            return false;
          }
        }
        if (query?.search) {
          const s = query.search.toLowerCase();
          const hit =
            (t.booking_code as string).toLowerCase().includes(s) ||
            ((t.driver_name as string) ?? '').toLowerCase().includes(s) ||
            ((t.customer_name as string) ?? '').toLowerCase().includes(s);
          if (!hit) return false;
        }
        return true;
      })
      .map((t) => ({
        id: t.id,
        bookingCode: t.booking_code,
        status: t.status,
        vehicleCategory: t.vehicle_category,
        customerName: t.customer_name,
        driverId: t.driver_id,
        driverName: t.driver_name,
        registrationNumber: t.registration_number,
        pickup: {
          address: t.pickup_address,
          lat: t.pickup_lat,
          lng: t.pickup_lng,
        },
        drop: {
          address: t.drop_address,
          lat: t.drop_lat,
          lng: t.drop_lng,
        },
        durationMin: t.duration_min,
        estimatedFare: Number(t.final_fare ?? t.estimated_fare),
        createdAt: t.created_at,
      }));

    return {
      drivers: filteredDrivers,
      trips: filteredTrips,
      staleThresholdSec,
      serverTime: new Date(nowMs).toISOString(),
    };
  }

  listCustomers(admin: AuthenticatedAdmin, search?: string) {
    const maskSensitive =
      admin.role === AdminRole.CUSTOMER_SUPPORT ||
      admin.role === AdminRole.OPERATIONS_MANAGER;

    const rows = this.dbService.db
      .prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 200')
      .all() as Array<Record<string, unknown>>;

    return {
      customers: rows
        .filter((u) => {
          if (!search) return true;
          const s = search.toLowerCase();
          return (
            ((u.full_name as string) ?? '').toLowerCase().includes(s) ||
            (u.phone as string).toLowerCase().includes(s) ||
            ((u.email as string) ?? '').toLowerCase().includes(s) ||
            (u.id as string).toLowerCase().includes(s)
          );
        })
        .map((u) => {
          const stats = this.dbService.db
            .prepare(
              `SELECT COUNT(*) as rides, COALESCE(SUM(CASE WHEN status = 'TRIP_COMPLETED' THEN COALESCE(final_fare, estimated_fare) ELSE 0 END), 0) as spent
               FROM trips WHERE customer_id = ?`,
            )
            .get(u.id as string) as { rides: number; spent: number };

          return {
            id: u.id,
            fullName: u.full_name ?? 'RIDS Rider',
            phone: maskSensitive
              ? maskPhone(u.phone as string)
              : u.phone,
            email: maskSensitive
              ? maskEmail(u.email as string | null)
              : u.email,
            accountStatus: u.account_status ?? 'ACTIVE',
            suspensionReason: u.suspension_reason ?? null,
            totalRides: stats.rides,
            totalSpending: Math.round(stats.spent * 100) / 100,
            rating: 4.9,
            createdAt: u.created_at,
          };
        }),
    };
  }

  getCustomerDetail(admin: AuthenticatedAdmin, userId: string) {
    const u = this.dbService.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!u) throw new NotFoundException('Customer not found');

    const maskSensitive =
      admin.role === AdminRole.CUSTOMER_SUPPORT ||
      admin.role === AdminRole.OPERATIONS_MANAGER;

    const trips = this.dbService.db
      .prepare('SELECT * FROM trips WHERE customer_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(userId);
    const payments = this.dbService.db
      .prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(userId);
    const tickets = this.dbService.db
      .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(userId);

    return {
      customer: {
        id: u.id,
        fullName: u.full_name ?? 'RIDS Rider',
        phone: maskSensitive ? maskPhone(u.phone as string) : u.phone,
        email: maskSensitive ? maskEmail(u.email as string | null) : u.email,
        accountStatus: u.account_status ?? 'ACTIVE',
        suspensionReason: u.suspension_reason ?? null,
        referralCode: u.referral_code,
        createdAt: u.created_at,
      },
      trips,
      payments,
      tickets,
    };
  }

  async suspendCustomer(
    admin: AuthenticatedAdmin,
    userId: string,
    reason?: string,
  ) {
    const u = this.dbService.db
      .prepare('SELECT id FROM users WHERE id = ?')
      .get(userId);
    if (!u) throw new NotFoundException('Customer not found');

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        "UPDATE users SET account_status = 'SUSPENDED', suspension_reason = ?, updated_at = ? WHERE id = ?",
      )
      .run(reason ?? 'Suspended by administrator', now, userId);
    this.dbService.db
      .prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?')
      .run(userId);

    this.logAudit(admin, 'CUSTOMER_SUSPENDED', 'USER', userId, reason);
    return { id: userId, accountStatus: 'SUSPENDED' };
  }

  restoreCustomer(admin: AuthenticatedAdmin, userId: string, reason?: string) {
    const u = this.dbService.db
      .prepare('SELECT id FROM users WHERE id = ?')
      .get(userId);
    if (!u) throw new NotFoundException('Customer not found');

    this.dbService.db
      .prepare(
        "UPDATE users SET account_status = 'ACTIVE', suspension_reason = NULL, updated_at = ? WHERE id = ?",
      )
      .run(new Date().toISOString(), userId);

    this.logAudit(admin, 'CUSTOMER_RESTORED', 'USER', userId, reason);
    return { id: userId, accountStatus: 'ACTIVE' };
  }

  async notifyCustomer(
    admin: AuthenticatedAdmin,
    userId: string,
    title: string,
    body: string,
  ) {
    await this.notificationsService.sendToUser(
      userId,
      title,
      body,
      NotificationType.ACCOUNT,
    );
    this.logAudit(admin, 'CUSTOMER_NOTIFIED', 'USER', userId, title);
    return { sent: true };
  }

  listDrivers(admin: AuthenticatedAdmin, search?: string, cityParam?: string) {
    const city = this.effectiveCity(admin, cityParam);
    const rows = (city
      ? this.dbService.db
          .prepare('SELECT * FROM drivers WHERE LOWER(working_city) = LOWER(?) ORDER BY created_at DESC')
          .all(city)
      : this.dbService.db
          .prepare('SELECT * FROM drivers ORDER BY created_at DESC')
          .all()) as Array<Record<string, unknown>>;

    return {
      drivers: rows
        .filter((d) => {
          if (!search) return true;
          const s = search.toLowerCase();
          return (
            (d.full_name as string).toLowerCase().includes(s) ||
            (d.phone as string).toLowerCase().includes(s) ||
            (d.registration_number as string).toLowerCase().includes(s) ||
            (d.id as string).toLowerCase().includes(s)
          );
        })
        .map((d) => {
          const earnings = this.dbService.db
            .prepare(
              "SELECT COALESCE(SUM(amount), 0) as total FROM driver_wallet_txns WHERE driver_id = ? AND txn_type = 'RIDE_EARNING'",
            )
            .get(d.id as string) as { total: number };
          const sub = this.dbService.db
            .prepare(
              "SELECT plan_code FROM driver_subscriptions WHERE driver_id = ? AND status = 'ACTIVE' ORDER BY expires_at DESC LIMIT 1",
            )
            .get(d.id as string) as { plan_code: string } | undefined;

          return {
            id: d.id,
            fullName: d.full_name,
            phone: d.phone,
            photoUrl: d.photo_url,
            vehicleCategory: d.vehicle_category,
            vehicleModel: d.vehicle_model,
            registrationNumber: d.registration_number,
            workingCity: d.working_city ?? 'Bengaluru',
            verificationStatus: d.verification_status ?? 'PENDING',
            isOnline: d.is_online === 1,
            rating: Number(d.rating ?? 5.0),
            completedRidesCount: Number(d.completed_rides_count ?? 0),
            subscriptionPlan: sub?.plan_code ?? 'FREE',
            totalEarnings: Math.round(earnings.total * 100) / 100,
            createdAt: d.created_at,
          };
        }),
    };
  }

  getDriverDetail(admin: AuthenticatedAdmin, driverId: string) {
    const profile = this.driverPortalService.getFullProfile(driverId);
    if (
      admin.role === AdminRole.CITY_ADMIN &&
      admin.assignedCity &&
      String(profile.workingCity ?? '').toLowerCase() !==
        admin.assignedCity.toLowerCase()
    ) {
      throw new ForbiddenException('Driver belongs to a different city');
    }
    const earnings = this.driverPortalService.getEarnings(driverId);
    const rides = this.dbService.db
      .prepare('SELECT * FROM trips WHERE driver_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(driverId);
    return { profile, earnings, rides };
  }

  verifyDriver(
    admin: AuthenticatedAdmin,
    driverId: string,
    dto: VerifyDriverAdminDto,
  ) {
    const profile = this.driverPortalService.getFullProfile(driverId);
    if (
      admin.role === AdminRole.CITY_ADMIN &&
      admin.assignedCity &&
      String(profile.workingCity ?? '').toLowerCase() !==
        admin.assignedCity.toLowerCase()
    ) {
      throw new ForbiddenException('Cannot verify driver outside assigned city');
    }
    const updated = this.driverPortalService.setVerificationStatus(
      driverId,
      dto.status as 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED',
      dto.reason,
    );
    this.logAudit(
      admin,
      `DRIVER_${dto.status}`,
      'DRIVER',
      driverId,
      dto.reason,
      { previousStatus: profile.verificationStatus, nextStatus: dto.status },
    );
    return updated;
  }

  notifyDriver(
    admin: AuthenticatedAdmin,
    driverId: string,
    title: string,
    body: string,
  ) {
    this.driverPortalService.createDriverNotification(
      driverId,
      title,
      body,
      'ADMIN_NOTICE',
    );
    this.logAudit(admin, 'DRIVER_NOTIFIED', 'DRIVER', driverId, title);
    return { sent: true };
  }

  listDocuments(admin: AuthenticatedAdmin) {
    const city = this.effectiveCity(admin);
    const rows = (city
      ? this.dbService.db
          .prepare(
            `SELECT dd.*, d.full_name as driver_name, d.working_city, d.registration_number
             FROM driver_documents dd
             JOIN drivers d ON d.id = dd.driver_id
             WHERE LOWER(d.working_city) = LOWER(?)
             ORDER BY dd.updated_at DESC`,
          )
          .all(city)
      : this.dbService.db
          .prepare(
            `SELECT dd.*, d.full_name as driver_name, d.working_city, d.registration_number
             FROM driver_documents dd
             JOIN drivers d ON d.id = dd.driver_id
             ORDER BY dd.updated_at DESC`,
          )
          .all()) as Array<Record<string, unknown>>;

    return {
      documents: rows.map((r) => {
        const exp = r.expiry_date as string | null;
        const isExpired = exp ? new Date(exp).getTime() < Date.now() : false;
        const maskedNum =
          r.doc_type === 'PAN_CARD'
            ? `${(r.doc_number as string).slice(0, 3)}****${(r.doc_number as string).slice(-2)}`
            : r.doc_number;
        return {
          id: r.id,
          driverId: r.driver_id,
          driverName: r.driver_name,
          workingCity: r.working_city,
          registrationNumber: r.registration_number,
          docType: r.doc_type,
          docNumber: maskedNum,
          docUrl: r.doc_url,
          expiryDate: exp,
          isExpired,
          status: isExpired && r.status === 'APPROVED' ? 'EXPIRED' : r.status,
          rejectionReason: r.rejection_reason,
          updatedAt: r.updated_at,
        };
      }),
    };
  }

  reviewDocument(
    admin: AuthenticatedAdmin,
    docId: string,
    status: string,
    reason?: string,
  ) {
    const doc = this.dbService.db
      .prepare('SELECT * FROM driver_documents WHERE id = ?')
      .get(docId) as Record<string, unknown> | undefined;
    if (!doc) throw new NotFoundException('Document not found');

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        'UPDATE driver_documents SET status = ?, rejection_reason = ?, updated_at = ? WHERE id = ?',
      )
      .run(status, reason ?? null, now, docId);

    this.logAudit(
      admin,
      `DOCUMENT_${status}`,
      'DRIVER_DOCUMENT',
      docId,
      reason,
      { driverId: doc.driver_id, docType: doc.doc_type },
    );
    return { id: docId, status };
  }

  listVehicles(admin: AuthenticatedAdmin) {
    const city = this.effectiveCity(admin);
    const rows = (city
      ? this.dbService.db
          .prepare('SELECT * FROM drivers WHERE LOWER(working_city) = LOWER(?)')
          .all(city)
      : this.dbService.db.prepare('SELECT * FROM drivers').all()) as Array<
      Record<string, unknown>
    >;
    const capacityMap: Record<string, number> = {
      BIKE: 1,
      AUTO: 3,
      MINI_CAB: 4,
      SEDAN: 4,
      SUV: 6,
    };

    return {
      vehicles: rows.map((d) => ({
        driverId: d.id,
        driverName: d.full_name,
        workingCity: d.working_city ?? 'Bengaluru',
        vehicleCategory: d.vehicle_category,
        vehicleModel: d.vehicle_model,
        vehicleColor: d.vehicle_color,
        registrationNumber: d.registration_number,
        capacity: capacityMap[d.vehicle_category as string] ?? 4,
        verificationStatus: d.verification_status,
        active: d.verified === 1,
      })),
    };
  }

  listTrips(
    admin: AuthenticatedAdmin,
    status?: string,
    search?: string,
    vehicleCategory?: string,
  ) {
    const city = this.effectiveCity(admin);
    const rows = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, d.full_name as driver_name,
                d.working_city as driver_city, d.registration_number
         FROM trips t
         JOIN users u ON u.id = t.customer_id
         LEFT JOIN drivers d ON d.id = t.driver_id
         ORDER BY t.created_at DESC LIMIT 200`,
      )
      .all() as Array<Record<string, unknown>>;

    return {
      trips: rows
        .filter((t) => {
          if (city && (t.driver_city as string | null) && (t.driver_city as string).toLowerCase() !== city.toLowerCase()) {
            return false;
          }
          if (status && status !== 'ALL' && t.status !== status) return false;
          if (
            vehicleCategory &&
            vehicleCategory !== 'ALL' &&
            t.vehicle_category !== vehicleCategory
          ) {
            return false;
          }
          if (search) {
            const s = search.toLowerCase();
            const hit =
              (t.booking_code as string).toLowerCase().includes(s) ||
              ((t.customer_name as string) ?? '').toLowerCase().includes(s) ||
              ((t.driver_name as string) ?? '').toLowerCase().includes(s);
            if (!hit) return false;
          }
          return true;
        })
        .map((t) => ({
          id: t.id,
          bookingCode: t.booking_code,
          customerId: t.customer_id,
          customerName: t.customer_name ?? 'RIDS Rider',
          driverId: t.driver_id,
          driverName: t.driver_name,
          registrationNumber: t.registration_number,
          vehicleCategory: t.vehicle_category,
          pickupAddress: t.pickup_address,
          dropAddress: t.drop_address,
          distanceKm: t.distance_km,
          durationMin: t.duration_min,
          estimatedFare: t.estimated_fare,
          finalFare: t.final_fare ?? t.estimated_fare,
          paymentMethod: t.payment_method,
          paymentStatus: t.payment_status,
          status: t.status,
          assignmentType: t.assignment_type,
          createdAt: t.created_at,
        })),
    };
  }

  getTripDetail(tripId: string) {
    const t = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, d.full_name as driver_name,
                d.registration_number, d.vehicle_model
         FROM trips t
         JOIN users u ON u.id = t.customer_id
         LEFT JOIN drivers d ON d.id = t.driver_id
         WHERE t.id = ?`,
      )
      .get(tripId) as Record<string, unknown> | undefined;
    if (!t) throw new NotFoundException('Trip not found');

    const payments = this.dbService.db
      .prepare('SELECT * FROM payments WHERE trip_id = ?')
      .all(tripId);
    const messages = this.dbService.db
      .prepare('SELECT * FROM trip_messages WHERE trip_id = ? ORDER BY created_at ASC')
      .all(tripId);

    return { trip: t, payments, messages };
  }

  listFareConfigs() {
    const rows = this.dbService.db
      .prepare('SELECT * FROM fare_configs ORDER BY city ASC, vehicle_category ASC, version DESC')
      .all() as Array<Record<string, unknown>>;
    return {
      configs: rows.map((r) => ({
        id: r.id,
        city: r.city,
        vehicleCategory: r.vehicle_category,
        baseFare: r.base_fare,
        perKm: r.per_km,
        perMin: r.per_min,
        minFare: r.min_fare,
        waitingFee: r.waiting_fee,
        cancellationFee: r.cancellation_fee,
        nightChargePercent: r.night_charge_percent,
        peakMultiplier: r.peak_multiplier,
        taxPercent: r.tax_percent,
        customerDiscountPercent: r.customer_discount_percent,
        platformFeePercent: r.platform_fee_percent,
        version: r.version,
        active: r.active === 1,
        createdAt: r.created_at,
      })),
    };
  }

  upsertFareConfig(admin: AuthenticatedAdmin, dto: UpsertFareConfigDto) {
    const now = new Date().toISOString();
    const latest = this.dbService.db
      .prepare(
        'SELECT MAX(version) as v FROM fare_configs WHERE LOWER(city) = LOWER(?) AND vehicle_category = ?',
      )
      .get(dto.city.trim(), dto.vehicleCategory) as { v: number | null };

    const nextVersion = (latest?.v ?? 0) + 1;
    this.dbService.db
      .prepare(
        'UPDATE fare_configs SET active = 0 WHERE LOWER(city) = LOWER(?) AND vehicle_category = ?',
      )
      .run(dto.city.trim(), dto.vehicleCategory);

    const id = uuidv4();
    this.dbService.db
      .prepare(
        `INSERT INTO fare_configs (
          id, city, vehicle_category, base_fare, per_km, per_min, min_fare,
          waiting_fee, cancellation_fee, night_charge_percent, peak_multiplier,
          tax_percent, customer_discount_percent, platform_fee_percent,
          version, active, updated_by_admin_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        id,
        dto.city.trim(),
        dto.vehicleCategory,
        dto.baseFare,
        dto.perKm,
        dto.perMin,
        dto.minFare,
        dto.waitingFee ?? 2,
        dto.cancellationFee ?? 25,
        dto.nightChargePercent ?? 20,
        dto.peakMultiplier ?? 1.0,
        dto.taxPercent ?? 5,
        dto.customerDiscountPercent ?? 0,
        dto.platformFeePercent ?? 15,
        nextVersion,
        admin.adminId,
        now,
      );

    this.logAudit(
      admin,
      'FARE_CONFIG_PUBLISHED',
      'FARE_CONFIG',
      id,
      dto.reason,
      { city: dto.city, vehicleCategory: dto.vehicleCategory, version: nextVersion },
    );

    return { id, version: nextVersion, active: true };
  }

  listCities() {
    const rows = this.dbService.db
      .prepare('SELECT * FROM cities ORDER BY city ASC')
      .all() as Array<Record<string, unknown>>;
    return {
      cities: rows.map((c) => ({
        id: c.id,
        state: c.state,
        city: c.city,
        serviceZones: JSON.parse(c.service_zones_json as string),
        pinCodes: c.pin_codes,
        availableCategories: JSON.parse(c.available_categories_json as string),
        operatingStatus: c.operating_status,
        regulatoryVerified: c.regulatory_verified === 1,
        licenceNumber: c.licence_number,
        supportPhone: c.support_phone,
        updatedAt: c.updated_at,
      })),
    };
  }

  upsertCity(admin: AuthenticatedAdmin, dto: UpsertCityDto) {
    if (dto.operatingStatus === 'ACTIVE' && !dto.regulatoryVerified) {
      throw new BadRequestException(
        'Cannot activate a city until regulatory permissions and operational readiness are verified.',
      );
    }

    const now = new Date().toISOString();
    const existing = this.dbService.db
      .prepare('SELECT id FROM cities WHERE LOWER(city) = LOWER(?)')
      .get(dto.city.trim()) as { id: string } | undefined;

    if (existing) {
      this.dbService.db
        .prepare(
          `UPDATE cities SET
            state = ?, service_zones_json = ?, pin_codes = ?, available_categories_json = ?,
            operating_status = ?, regulatory_verified = ?, licence_number = ?, support_phone = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          dto.state.trim(),
          JSON.stringify(dto.serviceZones),
          dto.pinCodes.trim(),
          JSON.stringify(dto.availableCategories),
          dto.operatingStatus ?? 'PAUSED',
          dto.regulatoryVerified ? 1 : 0,
          dto.licenceNumber ?? null,
          dto.supportPhone ?? null,
          now,
          existing.id,
        );
      this.logAudit(admin, 'CITY_UPDATED', 'CITY', existing.id, dto.city);
      return { id: existing.id, ...dto };
    }

    const id = uuidv4();
    this.dbService.db
      .prepare(
        `INSERT INTO cities (
          id, state, city, service_zones_json, pin_codes, available_categories_json,
          operating_status, regulatory_verified, licence_number, support_phone, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        dto.state.trim(),
        dto.city.trim(),
        JSON.stringify(dto.serviceZones),
        dto.pinCodes.trim(),
        JSON.stringify(dto.availableCategories),
        dto.operatingStatus ?? 'PAUSED',
        dto.regulatoryVerified ? 1 : 0,
        dto.licenceNumber ?? null,
        dto.supportPhone ?? null,
        now,
        now,
      );
    this.logAudit(admin, 'CITY_CREATED', 'CITY', id, dto.city);
    return { id, ...dto };
  }

  getSubscriptionsOverview() {
    const plans = this.dbService.db
      .prepare('SELECT * FROM subscription_plans ORDER BY price_inr ASC')
      .all() as Array<Record<string, unknown>>;
    const subscriptions = this.dbService.db
      .prepare(
        `SELECT s.*, d.full_name as driver_name, d.phone as driver_phone, p.name as plan_name
         FROM driver_subscriptions s
         JOIN drivers d ON d.id = s.driver_id
         JOIN subscription_plans p ON p.code = s.plan_code
         ORDER BY s.created_at DESC LIMIT 200`,
      )
      .all() as Array<Record<string, unknown>>;

    const activeSubs = subscriptions.filter((s) => s.status === 'ACTIVE');
    const expiredSubs = subscriptions.filter((s) => s.status === 'EXPIRED');
    const failedSubs = subscriptions.filter((s) => s.status === 'FAILED');
    const totalSubRevenue = activeSubs.reduce(
      (acc, s) => acc + Number(s.amount_inr ?? 0),
      0,
    );
    const dailyRevenue = activeSubs
      .filter((s) => s.plan_code === 'DAILY_PRO')
      .reduce((acc, s) => acc + Number(s.amount_inr ?? 0), 0);
    const monthlyRevenue = activeSubs
      .filter((s) => s.plan_code === 'MONTHLY_PRO')
      .reduce((acc, s) => acc + Number(s.amount_inr ?? 0), 0);

    return {
      metrics: {
        totalSubscriptionRevenue: totalSubRevenue,
        dailySubscriptionRevenue: dailyRevenue,
        monthlySubscriptionRevenue: monthlyRevenue,
        activeSubscriptions: activeSubs.length,
        expiredSubscriptions: expiredSubs.length,
        failedPayments: failedSubs.length,
      },
      plans: plans.map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
        priceInr: Number(p.price_inr),
        durationDays: Number(p.duration_days),
        platformFeePercent: Number(p.platform_fee_percent),
        features: JSON.parse(p.features_json as string),
        active: p.active === 1,
      })),
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        driverId: s.driver_id,
        driverName: s.driver_name,
        driverPhone: s.driver_phone,
        planCode: s.plan_code,
        planName: s.plan_name,
        amountInr: Number(s.amount_inr),
        status: s.status,
        paymentMethod: s.payment_method,
        startsAt: s.starts_at,
        expiresAt: s.expires_at,
        createdAt: s.created_at,
      })),
    };
  }

  upsertSubscriptionPlan(
    admin: AuthenticatedAdmin,
    dto: UpsertSubscriptionPlanDto,
  ) {
    const code = dto.code.trim().toUpperCase();
    this.dbService.db
      .prepare(
        `INSERT INTO subscription_plans (code, name, description, price_inr, duration_days, platform_fee_percent, features_json, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           price_inr = excluded.price_inr,
           duration_days = excluded.duration_days,
           platform_fee_percent = excluded.platform_fee_percent,
           features_json = excluded.features_json,
           active = excluded.active`,
      )
      .run(
        code,
        dto.name.trim(),
        dto.description.trim(),
        dto.priceInr,
        dto.durationDays,
        dto.platformFeePercent,
        JSON.stringify(dto.features),
        dto.active === false ? 0 : 1,
      );

    this.logAudit(admin, 'SUBSCRIPTION_PLAN_UPSERT', 'SUBSCRIPTION_PLAN', code, dto.name);
    return { code, saved: true };
  }

  getPaymentsAndRevenue() {
    const payments = this.dbService.db
      .prepare(
        `SELECT p.*, t.booking_code, u.full_name as customer_name, d.full_name as driver_name
         FROM payments p
         LEFT JOIN trips t ON t.id = p.trip_id
         LEFT JOIN users u ON u.id = p.user_id
         LEFT JOIN drivers d ON d.id = t.driver_id
         ORDER BY p.created_at DESC LIMIT 200`,
      )
      .all() as Array<Record<string, unknown>>;

    const refunds = payments.filter(
      (p) => p.status === 'REFUNDED' || p.status === 'REFUND_PENDING',
    );
    const totalCaptured = payments
      .filter((p) => p.status === 'CAPTURED')
      .reduce((acc, p) => acc + Number(p.amount ?? 0), 0);
    const platformFees = (
      this.dbService.db
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) as total FROM driver_wallet_txns WHERE txn_type = 'PLATFORM_FEE'",
        )
        .get() as { total: number }
    ).total;
    const subscriptionRev = (
      this.dbService.db
        .prepare(
          "SELECT COALESCE(SUM(amount_inr), 0) as total FROM driver_subscriptions WHERE status = 'ACTIVE'",
        )
        .get() as { total: number }
    ).total;

    return {
      revenue: {
        grossCapturedPayments: Math.round(totalCaptured * 100) / 100,
        platformCommissionRevenue: Math.round(platformFees * 100) / 100,
        subscriptionRevenue: Math.round(subscriptionRev * 100) / 100,
        totalRefunds: Math.round(
          refunds.reduce((a, r) => a + Number(r.amount ?? 0), 0) * 100,
        ) / 100,
      },
      payments: payments.map((p) => ({
        id: p.id,
        tripId: p.trip_id,
        bookingCode: p.booking_code,
        customerName: p.customer_name ?? 'RIDS Rider',
        driverName: p.driver_name ?? '-',
        amount: Number(p.amount),
        method: p.method,
        provider: p.provider,
        providerOrderId: p.provider_order_id,
        providerPaymentId: p.provider_payment_id,
        status: p.status,
        refundStatus: p.refund_status,
        receiptNumber: p.receipt_number,
        createdAt: p.created_at,
      })),
      refunds,
    };
  }

  async processRefund(
    admin: AuthenticatedAdmin,
    paymentId: string,
    reason?: string,
  ) {
    const payment = this.dbService.db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(paymentId) as Record<string, unknown> | undefined;
    if (!payment) throw new NotFoundException('Payment not found');
    if (
      payment.status !== PaymentStatus.CAPTURED &&
      payment.status !== PaymentStatus.REFUND_PENDING
    ) {
      throw new BadRequestException(
        `Cannot refund payment in status ${payment.status as string}`,
      );
    }

    const now = new Date().toISOString();
    const refundId = `rfnd_${uuidv4().slice(0, 12)}`;
    this.dbService.db
      .prepare(
        "UPDATE payments SET status = 'REFUNDED', refund_id = ?, refund_status = 'COMPLETED', updated_at = ? WHERE id = ?",
      )
      .run(refundId, now, paymentId);
    this.dbService.db
      .prepare("UPDATE trips SET payment_status = 'REFUNDED', updated_at = ? WHERE id = ?")
      .run(now, payment.trip_id as string);

    await this.notificationsService.sendToUser(
      payment.user_id as string,
      'Refund Processed',
      `Refund of ₹${payment.amount} (${refundId}) has been initiated.`,
      NotificationType.REFUND_UPDATE,
      { paymentId, refundId },
    );

    this.logAudit(
      admin,
      'PAYMENT_REFUNDED',
      'PAYMENT',
      paymentId,
      reason,
      { amount: payment.amount, refundId },
    );
    return { id: paymentId, status: 'REFUNDED', refundId };
  }

  listPayouts() {
    const rows = this.dbService.db
      .prepare(
        `SELECT p.*, d.full_name as driver_name, d.phone as driver_phone
         FROM driver_payouts p
         JOIN drivers d ON d.id = p.driver_id
         ORDER BY p.created_at DESC LIMIT 100`,
      )
      .all() as Array<Record<string, unknown>>;

    return {
      payouts: rows.map((r) => ({
        id: r.id,
        driverId: r.driver_id,
        driverName: r.driver_name,
        driverPhone: maskPhone(r.driver_phone as string),
        amount: Number(r.amount),
        payoutRef: r.payout_ref,
        bankVerified: r.bank_verified === 1,
        status: r.status,
        dualApprovalRequired: r.dual_approval_required === 1,
        approvedByAdminId: r.approved_by_admin_id,
        dualApprovedByAdminId: r.dual_approved_by_admin_id,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    };
  }

  createPayoutRequest(
    admin: AuthenticatedAdmin,
    driverId: string,
    amount: number,
    payoutRef: string,
  ) {
    const driver = this.dbService.db
      .prepare('SELECT id FROM drivers WHERE id = ?')
      .get(driverId);
    if (!driver) throw new NotFoundException('Driver not found');
    if (amount <= 0) throw new BadRequestException('Amount must be > 0');

    const settingsRow = this.dbService.db
      .prepare("SELECT value_json FROM system_settings WHERE key = 'platform'")
      .get() as { value_json: string } | undefined;
    const threshold = settingsRow
      ? Number(JSON.parse(settingsRow.value_json).dualApprovalThresholdInr ?? 10000)
      : 10000;

    const dualRequired = amount >= threshold ? 1 : 0;
    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO driver_payouts (
          id, driver_id, amount, payout_ref, bank_verified, status,
          dual_approval_required, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, 'PENDING', ?, ?, ?)`,
      )
      .run(id, driverId, amount, payoutRef, dualRequired, now, now);

    this.logAudit(admin, 'PAYOUT_CREATED', 'PAYOUT', id, undefined, {
      driverId,
      amount,
      dualRequired: dualRequired === 1,
    });
    return { id, status: 'PENDING', dualApprovalRequired: dualRequired === 1 };
  }

  approvePayout(admin: AuthenticatedAdmin, payoutId: string, reason?: string) {
    const payout = this.dbService.db
      .prepare('SELECT * FROM driver_payouts WHERE id = ?')
      .get(payoutId) as Record<string, unknown> | undefined;
    if (!payout) throw new NotFoundException('Payout not found');
    if (payout.status === 'COMPLETED') {
      throw new ConflictException('Payout is already completed');
    }

    const now = new Date().toISOString();
    if (payout.dual_approval_required === 1) {
      if (!payout.approved_by_admin_id) {
        this.dbService.db
          .prepare(
            "UPDATE driver_payouts SET status = 'AWAITING_SECOND_APPROVAL', approved_by_admin_id = ?, updated_at = ? WHERE id = ?",
          )
          .run(admin.adminId, now, payoutId);
        this.logAudit(admin, 'PAYOUT_FIRST_APPROVAL', 'PAYOUT', payoutId, reason);
        return { id: payoutId, status: 'AWAITING_SECOND_APPROVAL' };
      }
      if (payout.approved_by_admin_id === admin.adminId) {
        throw new ForbiddenException(
          'High-value payouts require dual approval by a second distinct finance/super administrator.',
        );
      }
      this.dbService.db
        .prepare(
          "UPDATE driver_payouts SET status = 'COMPLETED', dual_approved_by_admin_id = ?, updated_at = ? WHERE id = ?",
        )
        .run(admin.adminId, now, payoutId);
    } else {
      this.dbService.db
        .prepare(
          "UPDATE driver_payouts SET status = 'COMPLETED', approved_by_admin_id = ?, updated_at = ? WHERE id = ?",
        )
        .run(admin.adminId, now, payoutId);
    }

    this.dbService.db
      .prepare(
        `INSERT INTO driver_wallet_txns (id, driver_id, txn_type, direction, amount, description, status, created_at)
         VALUES (?, ?, 'SETTLEMENT', 'DEBIT', ?, ?, 'COMPLETED', ?)`,
      )
      .run(
        uuidv4(),
        payout.driver_id as string,
        Number(payout.amount),
        `Bank/UPI settlement (${payout.payout_ref as string})`,
        now,
      );

    this.logAudit(admin, 'PAYOUT_COMPLETED', 'PAYOUT', payoutId, reason, {
      amount: payout.amount,
    });
    return { id: payoutId, status: 'COMPLETED' };
  }

  listCouponsAndReferrals() {
    const coupons = this.dbService.db
      .prepare('SELECT * FROM coupons ORDER BY code ASC')
      .all() as Array<Record<string, unknown>>;
    const redemptions = this.dbService.db
      .prepare('SELECT coupon_code, COUNT(*) as uses, COALESCE(SUM(discount_amount), 0) as total_discount FROM coupon_redemptions GROUP BY coupon_code')
      .all() as Array<{ coupon_code: string; uses: number; total_discount: number }>;
    const referrals = this.dbService.db
      .prepare(
        `SELECT r.*, u1.full_name as referrer_name, u2.full_name as referred_name
         FROM referral_rewards r
         LEFT JOIN users u1 ON u1.id = r.referrer_user_id
         LEFT JOIN users u2 ON u2.id = r.referred_user_id
         ORDER BY r.created_at DESC LIMIT 100`,
      )
      .all();

    return {
      coupons: coupons.map((c) => {
        const stat = redemptions.find((r) => r.coupon_code === c.code);
        return {
          code: c.code,
          title: c.title,
          description: c.description,
          discountType: c.discount_type,
          discountValue: Number(c.discount_value),
          maxDiscount: Number(c.max_discount),
          minBookingAmount: Number(c.min_booking_amount),
          vehicleCategories: c.vehicle_categories
            ? JSON.parse(c.vehicle_categories as string)
            : null,
          city: c.city ?? null,
          expiresAt: c.expires_at,
          active: c.active === 1,
          redemptions: stat?.uses ?? 0,
          totalDiscountGiven: stat?.total_discount ?? 0,
        };
      }),
      referrals,
    };
  }

  upsertCoupon(admin: AuthenticatedAdmin, dto: UpsertCouponDto) {
    const code = dto.code.trim().toUpperCase();
    this.dbService.db
      .prepare(
        `INSERT INTO coupons (code, title, description, discount_type, discount_value, max_discount, min_booking_amount, vehicle_categories, city, expires_at, active, max_uses_per_user)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5)
         ON CONFLICT(code) DO UPDATE SET
           title = excluded.title,
           description = excluded.description,
           discount_type = excluded.discount_type,
           discount_value = excluded.discount_value,
           max_discount = excluded.max_discount,
           min_booking_amount = excluded.min_booking_amount,
           vehicle_categories = excluded.vehicle_categories,
           city = excluded.city,
           expires_at = excluded.expires_at,
           active = excluded.active`,
      )
      .run(
        code,
        dto.title.trim(),
        dto.description.trim(),
        dto.discountType,
        dto.discountValue,
        dto.maxDiscount,
        dto.minBookingAmount,
        dto.vehicleCategories ? JSON.stringify(dto.vehicleCategories) : null,
        dto.city?.trim() ?? null,
        dto.expiresAt,
        dto.active === false ? 0 : 1,
      );
    this.logAudit(admin, 'COUPON_UPSERT', 'COUPON', code);
    return { code, saved: true };
  }

  listSupportTickets() {
    const customerTickets = this.dbService.db
      .prepare(
        `SELECT t.*, 'CUSTOMER' as source, u.full_name as requester_name
         FROM support_tickets t LEFT JOIN users u ON u.id = t.user_id`,
      )
      .all() as Array<Record<string, unknown>>;
    const driverTickets = this.dbService.db
      .prepare(
        `SELECT t.*, 'DRIVER' as source, d.full_name as requester_name
         FROM driver_support_tickets t LEFT JOIN drivers d ON d.id = t.driver_id`,
      )
      .all() as Array<Record<string, unknown>>;

    const all = [...customerTickets, ...driverTickets].sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at)),
    );
    return { tickets: all };
  }

  updateSupportTicket(
    admin: AuthenticatedAdmin,
    ticketId: string,
    status: string,
    resolutionNotes?: string,
  ) {
    const now = new Date().toISOString();
    const r1 = this.dbService.db
      .prepare(
        'UPDATE support_tickets SET status = ?, assigned_agent = ?, resolution_notes = ?, updated_at = ? WHERE id = ?',
      )
      .run(status, admin.fullName, resolutionNotes ?? null, now, ticketId);

    if (Number(r1.changes) === 0) {
      this.dbService.db
        .prepare(
          'UPDATE driver_support_tickets SET status = ?, updated_at = ? WHERE id = ?',
        )
        .run(status, now, ticketId);
    }

    this.logAudit(admin, 'TICKET_UPDATED', 'SUPPORT_TICKET', ticketId, status);
    return { id: ticketId, status };
  }

  listIncidents() {
    const rows = this.dbService.db
      .prepare(
        `SELECT s.*, u.full_name as customer_name, t.booking_code
         FROM sos_alerts s
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN trips t ON t.id = s.trip_id
         ORDER BY s.created_at DESC LIMIT 100`,
      )
      .all();
    return { incidents: rows };
  }

  updateIncident(
    admin: AuthenticatedAdmin,
    incidentId: string,
    status: string,
    resolutionNotes?: string,
  ) {
    const res = this.dbService.db
      .prepare(
        'UPDATE sos_alerts SET status = ?, assigned_officer = ?, resolution_notes = ? WHERE id = ?',
      )
      .run(status, admin.fullName, resolutionNotes ?? null, incidentId);
    if (Number(res.changes) === 0) {
      throw new NotFoundException('SOS incident not found');
    }
    this.logAudit(
      admin,
      'SOS_INCIDENT_UPDATED',
      'SOS_ALERT',
      incidentId,
      status,
      { resolutionNotes },
    );
    return { id: incidentId, status };
  }

  async broadcastAnnouncement(
    admin: AuthenticatedAdmin,
    dto: CreateAnnouncementDto,
  ) {
    const id = uuidv4();
    const now = new Date().toISOString();

    if (dto.targetAudience === 'ALL_CUSTOMERS' || dto.targetAudience === 'CITY') {
      const users = this.dbService.db
        .prepare('SELECT id FROM users')
        .all() as Array<{ id: string }>;
      for (const u of users) {
        await this.notificationsService.sendToUser(
          u.id,
          dto.title,
          dto.body,
          NotificationType.PROMO,
        );
      }
    }

    if (
      dto.targetAudience === 'ALL_DRIVERS' ||
      dto.targetAudience === 'VEHICLE_CATEGORY'
    ) {
      const drivers = this.dbService.db
        .prepare('SELECT id, vehicle_category FROM drivers')
        .all() as Array<{ id: string; vehicle_category: string }>;
      for (const d of drivers) {
        if (
          dto.targetCategory &&
          d.vehicle_category !== dto.targetCategory
        ) {
          continue;
        }
        this.driverPortalService.createDriverNotification(
          d.id,
          dto.title,
          dto.body,
          'ANNOUNCEMENT',
        );
      }
    }

    this.dbService.db
      .prepare(
        `INSERT INTO admin_announcements (id, title, body, target_audience, target_city, target_category, channel, sent_at, created_by_admin_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        dto.title,
        dto.body,
        dto.targetAudience,
        dto.targetCity ?? null,
        dto.targetCategory ?? null,
        dto.channel,
        now,
        admin.adminId,
        now,
      );

    this.logAudit(admin, 'ANNOUNCEMENT_SENT', 'ANNOUNCEMENT', id, dto.title);
    return { id, sentAt: now };
  }

  listAnnouncements() {
    return {
      announcements: this.dbService.db
        .prepare('SELECT * FROM admin_announcements ORDER BY created_at DESC LIMIT 50')
        .all(),
    };
  }

  listCompliance() {
    return {
      records: this.dbService.db
        .prepare('SELECT * FROM compliance_records ORDER BY updated_at DESC')
        .all(),
    };
  }

  createCompliance(admin: AuthenticatedAdmin, dto: CreateComplianceDto) {
    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO compliance_records (id, state, city, title, category, licence_number, grant_date, expiry_date, status, notes, updated_by_admin_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        dto.state,
        dto.city,
        dto.title,
        dto.category,
        dto.licenceNumber ?? null,
        dto.grantDate ?? null,
        dto.expiryDate ?? null,
        dto.status,
        dto.notes ?? null,
        admin.adminId,
        now,
        now,
      );
    this.logAudit(admin, 'COMPLIANCE_CREATED', 'COMPLIANCE', id, dto.title);
    return { id, ...dto };
  }

  getReports(admin: AuthenticatedAdmin, reportType = 'bookings') {
    const dash = this.getDashboard(admin, '30d');
    const trips = this.listTrips(admin).trips;
    const payments = this.getPaymentsAndRevenue();

    return {
      reportType,
      generatedAt: new Date().toISOString(),
      summary: dash.kpis,
      rows:
        reportType === 'revenue' || reportType === 'payments'
          ? payments.payments
          : trips,
    };
  }

  exportReportCsv(admin: AuthenticatedAdmin, reportType = 'bookings'): string {
    const data = this.getReports(admin, reportType);
    const rows = data.rows as Array<Record<string, unknown>>;
    if (rows.length === 0) {
      return 'message\nNo records available for selected filters\n';
    }
    const headers = Object.keys(rows[0]);
    const escapeCsv = (val: unknown) => {
      const str = val === null || val === undefined ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
    ];
    this.logAudit(admin, 'REPORT_EXPORTED_CSV', 'REPORT', reportType);
    return lines.join('\n');
  }

  getSettings() {
    const row = this.dbService.db
      .prepare("SELECT value_json, updated_at FROM system_settings WHERE key = 'platform'")
      .get() as { value_json: string; updated_at: string } | undefined;
    return {
      settings: row ? JSON.parse(row.value_json) : {},
      updatedAt: row?.updated_at ?? null,
    };
  }

  updateSettings(
    admin: AuthenticatedAdmin,
    patch: Record<string, unknown>,
  ) {
    const current = this.getSettings().settings as Record<string, unknown>;
    const next = { ...current, ...patch };
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_by_admin_id, updated_at)
         VALUES ('platform', ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_by_admin_id = excluded.updated_by_admin_id,
           updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(next), admin.adminId, now);

    this.logAudit(admin, 'SYSTEM_SETTINGS_UPDATED', 'SETTINGS', 'platform', undefined, patch);
    this.realtimeGateway.emitRemoteConfigUpdated({
      version: now,
      updatedAt: now,
    });
    return { settings: next, updatedAt: now };
  }

  listAdmins() {
    const rows = this.dbService.db
      .prepare(
        'SELECT id, email, full_name, role, permissions_json, assigned_city, mfa_enabled, is_active, created_at FROM admins ORDER BY created_at DESC',
      )
      .all() as Array<Record<string, unknown>>;
    return {
      admins: rows.map((a) => ({
        id: a.id,
        email: a.email,
        fullName: a.full_name,
        role: a.role,
        permissions: JSON.parse(a.permissions_json as string),
        assignedCity: a.assigned_city,
        mfaEnabled: a.mfa_enabled === 1,
        isActive: a.is_active === 1,
        createdAt: a.created_at,
      })),
    };
  }

  createAdminUser(admin: AuthenticatedAdmin, dto: CreateAdminUserDto) {
    const email = dto.email.trim().toLowerCase();
    const exists = this.dbService.db
      .prepare('SELECT id FROM admins WHERE email = ?')
      .get(email);
    if (exists) throw new ConflictException('Admin email already exists');

    const id = `adm-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const perms = dto.permissions?.length
      ? dto.permissions
      : ROLE_DEFAULT_PERMISSIONS[dto.role];

    this.dbService.db
      .prepare(
        `INSERT INTO admins (id, email, password_hash, full_name, role, permissions_json, assigned_city, mfa_enabled, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
      )
      .run(
        id,
        email,
        hashPassword(dto.password),
        dto.fullName.trim(),
        dto.role,
        JSON.stringify(perms),
        dto.assignedCity?.trim() ?? null,
        now,
        now,
      );

    this.logAudit(admin, 'ADMIN_USER_CREATED', 'ADMIN', id, dto.role, { email });
    return {
      id,
      email,
      fullName: dto.fullName.trim(),
      role: dto.role,
      permissions: perms,
      assignedCity: dto.assignedCity ?? null,
    };
  }

  updateAdminUser(
    admin: AuthenticatedAdmin,
    targetId: string,
    dto: UpdateAdminUserDto,
  ) {
    const existing = this.dbService.db
      .prepare('SELECT * FROM admins WHERE id = ?')
      .get(targetId) as Record<string, unknown> | undefined;
    if (!existing) throw new NotFoundException('Admin user not found');

    const role = dto.role ?? (existing.role as AdminRole);
    const perms = dto.permissions
      ? JSON.stringify(dto.permissions)
      : dto.role
        ? JSON.stringify(ROLE_DEFAULT_PERMISSIONS[dto.role])
        : (existing.permissions_json as string);

    this.dbService.db
      .prepare(
        'UPDATE admins SET role = ?, permissions_json = ?, assigned_city = ?, is_active = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        role,
        perms,
        dto.assignedCity !== undefined
          ? dto.assignedCity
          : (existing.assigned_city as string | null),
        dto.isActive !== undefined
          ? dto.isActive
            ? 1
            : 0
          : (existing.is_active as number),
        new Date().toISOString(),
        targetId,
      );

    this.logAudit(admin, 'ADMIN_USER_UPDATED', 'ADMIN', targetId, undefined, dto);
    return { id: targetId, updated: true };
  }

  listAuditLogs() {
    return {
      logs: this.dbService.db
        .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 200')
        .all(),
    };
  }
}
