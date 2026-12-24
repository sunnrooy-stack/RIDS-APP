import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import {
  ACTIVE_TRIP_STATUSES,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  TripStatus,
  VehicleCategory,
} from '../../common/enums';
import { haversineDistanceKm } from '../../common/geo.util';
import { loadConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { DriversService } from '../drivers/drivers.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { TripsService } from '../trips/trips.service';
import {
  AutoAcceptPrefsDto,
  DriverAvailabilityDto,
  DriverDocumentInputDto,
  DriverLocationPingDto,
  DriverOnboardingDto,
  DriverSosDto,
  DriverSupportTicketDto,
  UpdateDriverProfileDto,
} from './driver-portal.dto';

@Injectable()
export class DriverPortalService {
  private readonly logger = new Logger(DriverPortalService.name);

  constructor(
    private readonly dbService: DatabaseService,
    private readonly driversService: DriversService,
    private readonly tripsService: TripsService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  registerOrComplete(
    authenticatedDriverId: string | null,
    dto: DriverOnboardingDto,
  ) {
    const driverId = authenticatedDriverId ?? dto.id;
    if (!driverId) {
      throw new BadRequestException('Driver ID is required');
    }

    const existing = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    const serviceCats = dto.serviceCategories?.length
      ? dto.serviceCategories
      : [dto.vehicleCategory];

    if (!existing) {
      this.dbService.db
        .prepare(
          `INSERT INTO drivers (
            id, full_name, phone, email, address, dob, photo_url, working_city,
            rating, rating_count, vehicle_category, vehicle_model, vehicle_color,
            registration_number, service_categories, is_online, is_available,
            location_sharing_enabled, verified, verification_status,
            is_profile_complete, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5.0, 0, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, 1, ?, ?)`,
        )
        .run(
          driverId,
          dto.fullName.trim(),
          dto.phone ?? '+919900000000',
          dto.email?.trim() ?? null,
          dto.address?.trim() ?? null,
          dto.dob ?? null,
          dto.photoUrl ?? null,
          dto.workingCity?.trim() ?? 'Bengaluru',
          dto.vehicleCategory,
          dto.vehicleModel.trim(),
          dto.vehicleColor.trim(),
          dto.registrationNumber.trim().toUpperCase(),
          JSON.stringify(serviceCats),
          authenticatedDriverId ? 'PENDING' : 'APPROVED',
          now,
          now,
        );
    } else {
      this.dbService.db
        .prepare(
          `UPDATE drivers SET
            full_name = ?, email = ?, address = ?, dob = ?, photo_url = ?,
            working_city = ?, vehicle_category = ?, vehicle_model = ?,
            vehicle_color = ?, registration_number = ?, service_categories = ?,
            is_profile_complete = 1, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          dto.fullName.trim(),
          dto.email?.trim() ?? (existing.email as string | null),
          dto.address?.trim() ?? (existing.address as string | null),
          dto.dob ?? (existing.dob as string | null),
          dto.photoUrl ?? (existing.photo_url as string | null),
          dto.workingCity?.trim() ??
            (existing.working_city as string | null) ??
            'Bengaluru',
          dto.vehicleCategory,
          dto.vehicleModel.trim(),
          dto.vehicleColor.trim(),
          dto.registrationNumber.trim().toUpperCase(),
          JSON.stringify(serviceCats),
          now,
          driverId,
        );
    }

    if (dto.documents && dto.documents.length > 0) {
      this.upsertDocuments(driverId, dto.documents);
    }

    return this.getFullProfile(driverId);
  }

  upsertDocuments(driverId: string, docs: DriverDocumentInputDto[]) {
    const now = new Date().toISOString();
    const stmt = this.dbService.db.prepare(`
      INSERT INTO driver_documents (id, driver_id, doc_type, doc_number, doc_url, expiry_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
      ON CONFLICT(driver_id, doc_type) DO UPDATE SET
        doc_number = excluded.doc_number,
        doc_url = excluded.doc_url,
        expiry_date = excluded.expiry_date,
        status = 'PENDING',
        rejection_reason = NULL,
        updated_at = excluded.updated_at
    `);

    for (const d of docs) {
      stmt.run(
        uuidv4(),
        driverId,
        d.docType,
        d.docNumber.trim(),
        d.docUrl ?? null,
        d.expiryDate ?? null,
        now,
        now,
      );
    }

    return this.getFullProfile(driverId);
  }

  setVerificationStatus(
    driverId: string,
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED',
    notes?: string,
  ) {
    const driver = this.dbService.db
      .prepare('SELECT id FROM drivers WHERE id = ?')
      .get(driverId);
    if (!driver) throw new NotFoundException('Driver not found');

    const now = new Date().toISOString();
    const verified = status === 'APPROVED' ? 1 : 0;

    this.dbService.db
      .prepare(
        `UPDATE drivers
         SET verification_status = ?, verification_notes = ?, verified = ?,
             is_online = CASE WHEN ? = 0 THEN 0 ELSE is_online END,
             is_available = CASE WHEN ? = 0 THEN 0 ELSE is_available END,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(status, notes ?? null, verified, verified, verified, now, driverId);

    this.dbService.db
      .prepare(
        `UPDATE driver_documents
         SET status = ?, rejection_reason = ?, updated_at = ?
         WHERE driver_id = ?`,
      )
      .run(status, status === 'REJECTED' ? (notes ?? 'Rejected') : null, now, driverId);

    this.createDriverNotification(
      driverId,
      `Account Verification ${status}`,
      status === 'APPROVED'
        ? 'Your documents are approved! You can now go online and accept rides.'
        : (notes ?? `Your verification status changed to ${status}.`),
      'VERIFICATION',
    );

    return this.getFullProfile(driverId);
  }

  getFullProfile(driverId: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundException('Driver not found');

    const docs = this.dbService.db
      .prepare(
        'SELECT id, doc_type, doc_number, doc_url, expiry_date, status, rejection_reason, updated_at FROM driver_documents WHERE driver_id = ?',
      )
      .all(driverId) as Array<Record<string, unknown>>;

    const prefs = this.getAutoAcceptPreferences(driverId);
    const activeSubscription =
      this.subscriptionsService.getActiveSubscription(driverId);

    return {
      id: row.id,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email ?? null,
      address: row.address ?? null,
      dob: row.dob ?? null,
      photoUrl: row.photo_url ?? null,
      workingCity: row.working_city ?? 'Bengaluru',
      rating: Number(row.rating ?? 5.0),
      ratingCount: Number(row.rating_count ?? 0),
      completedRidesCount: Number(row.completed_rides_count ?? 0),
      vehicleCategory: row.vehicle_category,
      vehicleModel: row.vehicle_model,
      vehicleColor: row.vehicle_color,
      registrationNumber: row.registration_number,
      serviceCategories: row.service_categories
        ? JSON.parse(row.service_categories as string)
        : [row.vehicle_category],
      isOnline: row.is_online === 1,
      isAvailable: row.is_available === 1,
      locationSharingEnabled: row.location_sharing_enabled === 1,
      verified: row.verified === 1,
      verificationStatus: row.verification_status ?? 'PENDING',
      verificationNotes: row.verification_notes ?? null,
      isProfileComplete: row.is_profile_complete === 1,
      language: row.language ?? 'en',
      currentLat: row.current_lat,
      currentLng: row.current_lng,
      documents: docs.map((d) => ({
        id: d.id,
        docType: d.doc_type,
        docNumber: d.doc_number,
        docUrl: d.doc_url,
        expiryDate: d.expiry_date,
        status: d.status,
        rejectionReason: d.rejection_reason,
        updatedAt: d.updated_at,
      })),
      autoAcceptPrefs: prefs,
      activeSubscription,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  updateProfile(driverId: string, dto: UpdateDriverProfileDto) {
    const existing = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!existing) throw new NotFoundException('Driver not found');

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `UPDATE drivers
         SET full_name = ?, email = ?, address = ?, photo_url = ?,
             working_city = ?, language = ?, fcm_token = ?,
             service_categories = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        dto.fullName?.trim() ?? (existing.full_name as string),
        dto.email?.trim() ?? (existing.email as string | null),
        dto.address?.trim() ?? (existing.address as string | null),
        dto.photoUrl ?? (existing.photo_url as string | null),
        dto.workingCity?.trim() ?? (existing.working_city as string | null),
        dto.language ?? (existing.language as string),
        dto.fcmToken ?? (existing.fcm_token as string | null),
        dto.serviceCategories
          ? JSON.stringify(dto.serviceCategories)
          : (existing.service_categories as string | null),
        now,
        driverId,
      );

    return this.getFullProfile(driverId);
  }

  setAvailability(driverId: string, dto: DriverAvailabilityDto) {
    const driver = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!driver) throw new NotFoundException('Driver not found');

    const now = new Date().toISOString();
    if (dto.goOnline) {
      if (driver.verification_status !== 'APPROVED') {
        throw new ForbiddenException(
          `Cannot go online: verification status is ${driver.verification_status as string}`,
        );
      }
      if (!driver.registration_number || !driver.vehicle_model) {
        throw new ForbiddenException(
          'Vehicle details must be completed before going online',
        );
      }
      const expiredOrRejected = this.dbService.db
        .prepare(
          "SELECT doc_type, status, expiry_date FROM driver_documents WHERE driver_id = ?",
        )
        .all(driverId) as Array<{
        doc_type: string;
        status: string;
        expiry_date: string | null;
      }>;

      for (const doc of expiredOrRejected) {
        if (doc.status === 'REJECTED' || doc.status === 'EXPIRED') {
          throw new ForbiddenException(
            `Document ${doc.doc_type} is ${doc.status}. Please update before going online.`,
          );
        }
        if (doc.expiry_date && new Date(doc.expiry_date).getTime() < Date.now()) {
          throw new ForbiddenException(
            `Document ${doc.doc_type} has expired. Please renew before going online.`,
          );
        }
      }

      const activeTrip = this.getDriverActiveTripRow(driverId);
      const isAvailable = activeTrip ? 0 : 1;

      this.dbService.db
        .prepare(
          `UPDATE drivers
           SET is_online = 1, is_available = ?, location_sharing_enabled = 1,
               current_lat = COALESCE(?, current_lat),
               current_lng = COALESCE(?, current_lng),
               working_city = COALESCE(?, working_city),
               last_location_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          isAvailable,
          dto.lat ?? null,
          dto.lng ?? null,
          dto.serviceArea ?? null,
          now,
          now,
          driverId,
        );

      const updatedOnline = this.dbService.db
        .prepare(
          `SELECT id, full_name, vehicle_category, vehicle_model, registration_number,
                  working_city, current_lat, current_lng, heading, accuracy_meters,
                  speed_mps, location_recorded_at, last_location_at
           FROM drivers WHERE id = ?`,
        )
        .get(driverId) as Record<string, unknown> | undefined;
      if (updatedOnline) {
        this.realtimeGateway.emitAdminDriverLocation({
          driverId,
          fullName: String(updatedOnline.full_name ?? ''),
          vehicleCategory: String(updatedOnline.vehicle_category ?? ''),
          vehicleModel: (updatedOnline.vehicle_model as string) ?? null,
          registrationNumber: (updatedOnline.registration_number as string) ?? null,
          workingCity: (updatedOnline.working_city as string) ?? null,
          isOnline: true,
          isAvailable: isAvailable === 1,
          lat: (updatedOnline.current_lat as number | null) ?? null,
          lng: (updatedOnline.current_lng as number | null) ?? null,
          heading: Number(updatedOnline.heading ?? 0),
          accuracy: (updatedOnline.accuracy_meters as number | null) ?? null,
          speed: (updatedOnline.speed_mps as number | null) ?? null,
          activeTripId: (activeTrip?.id as string) ?? null,
          locationRecordedAt: (updatedOnline.location_recorded_at as string | null) ?? now,
          lastLocationAt: (updatedOnline.last_location_at as string | null) ?? now,
        });
      }
    } else {
      this.dbService.db
        .prepare(
          `UPDATE drivers
           SET is_online = 0, is_available = 0, location_sharing_enabled = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(now, driverId);

      const updatedOffline = this.dbService.db
        .prepare(
          `SELECT id, full_name, vehicle_category, vehicle_model, registration_number,
                  working_city, current_lat, current_lng, heading, accuracy_meters,
                  speed_mps, location_recorded_at, last_location_at
           FROM drivers WHERE id = ?`,
        )
        .get(driverId) as Record<string, unknown> | undefined;
      if (updatedOffline) {
        this.realtimeGateway.emitAdminDriverLocation({
          driverId,
          fullName: String(updatedOffline.full_name ?? ''),
          vehicleCategory: String(updatedOffline.vehicle_category ?? ''),
          vehicleModel: (updatedOffline.vehicle_model as string) ?? null,
          registrationNumber: (updatedOffline.registration_number as string) ?? null,
          workingCity: (updatedOffline.working_city as string) ?? null,
          isOnline: false,
          isAvailable: false,
          lat: (updatedOffline.current_lat as number | null) ?? null,
          lng: (updatedOffline.current_lng as number | null) ?? null,
          heading: Number(updatedOffline.heading ?? 0),
          accuracy: (updatedOffline.accuracy_meters as number | null) ?? null,
          speed: (updatedOffline.speed_mps as number | null) ?? null,
          activeTripId: null,
          locationRecordedAt: (updatedOffline.location_recorded_at as string | null) ?? null,
          lastLocationAt: (updatedOffline.last_location_at as string | null) ?? null,
        });
      }
    }

    return this.getFullProfile(driverId);
  }

  pingLocation(authenticatedDriverId: string | null, dto: DriverLocationPingDto) {
    const driverId = authenticatedDriverId ?? dto.driverId;
    if (!driverId) throw new BadRequestException('driverId is required');

    const driver = this.dbService.db
      .prepare('SELECT is_online, is_available, location_sharing_enabled FROM drivers WHERE id = ?')
      .get(driverId) as
      | {
          is_online: number;
          is_available: number;
          location_sharing_enabled: number;
        }
      | undefined;

    if (!driver) throw new NotFoundException('Driver not found');

    const activeTrip = this.getDriverActiveTripRow(driverId);
    return this.driversService.updateDriverLocation({
      driverId,
      lat: dto.lat,
      lng: dto.lng,
      heading: dto.heading,
      accuracy: dto.accuracy,
      speed: dto.speed,
      recordedAt: dto.recordedAt,
      isOnline: dto.isOnline ?? driver.is_online === 1,
      isAvailable: dto.isAvailable ?? (driver.is_online === 1 && !activeTrip),
      locationSharingEnabled:
        dto.locationSharingEnabled ?? driver.location_sharing_enabled === 1,
      activeTripId: dto.activeTripId ?? (activeTrip?.id as string | undefined),
      etaMinutes: dto.etaMinutes,
    });
  }

  getRequestsAndHistory(driverId: string) {
    const driver = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!driver) throw new NotFoundException('Driver not found');

    const categories: string[] = driver.service_categories
      ? JSON.parse(driver.service_categories as string)
      : [driver.vehicle_category as string];

    let newRequests: Array<Record<string, unknown>> = [];
    if (
      driver.is_online === 1 &&
      driver.verification_status === 'APPROVED' &&
      !this.getDriverActiveTripRow(driverId)
    ) {
      const catPlaceholders = categories.map(() => '?').join(',');
      const rows = this.dbService.db
        .prepare(
          `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
           FROM trips t
           JOIN users u ON u.id = t.customer_id
           WHERE t.status = 'SEARCHING_FOR_DRIVER'
             AND t.driver_id IS NULL
             AND t.vehicle_category IN (${catPlaceholders})
             AND t.id NOT IN (
               SELECT trip_id FROM driver_request_rejections WHERE driver_id = ?
             )
           ORDER BY t.created_at DESC LIMIT 20`,
        )
        .all(...categories, driverId) as Array<Record<string, unknown>>;

      newRequests = rows.map((r) => this.formatRequestForDriver(r, driver));
    }

    const activeRow = this.getDriverActiveTripRow(driverId);
    const completedRows = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
         FROM trips t JOIN users u ON u.id = t.customer_id
         WHERE t.driver_id = ? AND t.status = 'TRIP_COMPLETED'
         ORDER BY t.completed_at DESC LIMIT 50`,
      )
      .all(driverId) as Array<Record<string, unknown>>;

    const cancelledRows = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
         FROM trips t JOIN users u ON u.id = t.customer_id
         WHERE t.driver_id = ? AND t.status = 'TRIP_CANCELLED'
         ORDER BY t.cancelled_at DESC LIMIT 50`,
      )
      .all(driverId) as Array<Record<string, unknown>>;

    return {
      newRequests,
      activeRide: activeRow
        ? this.formatRequestForDriver(activeRow, driver)
        : null,
      upcomingAssignments: [],
      completedRides: completedRows.map((r) =>
        this.formatRequestForDriver(r, driver),
      ),
      cancelledRides: cancelledRows.map((r) =>
        this.formatRequestForDriver(r, driver),
      ),
    };
  }

  async acceptRequest(
    driverId: string,
    tripId: string,
    assignmentType: 'MANUAL' | 'AUTO_ACCEPT' = 'MANUAL',
  ) {
    const driver = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!driver) throw new NotFoundException('Driver not found');
    if (driver.verification_status !== 'APPROVED') {
      throw new ForbiddenException(
        'Unverified drivers cannot accept rides',
      );
    }
    if (driver.is_online !== 1) {
      throw new ConflictException('Driver must be ONLINE to accept rides');
    }
    if (this.getDriverActiveTripRow(driverId)) {
      throw new ConflictException('Driver already has an active ride');
    }

    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;
    if (!trip) throw new NotFoundException('Ride request not found');

    const now = new Date().toISOString();
    let etaMinutes = 4;
    if (driver.current_lat != null && driver.current_lng != null) {
      const pickupKm = haversineDistanceKm(
        Number(driver.current_lat),
        Number(driver.current_lng),
        Number(trip.pickup_lat),
        Number(trip.pickup_lng),
      );
      etaMinutes = Math.max(2, Math.ceil(pickupKm * 2.8));
    }

    // Atomic compare-and-set in SQLite: prevents simultaneous duplicate ride assignment
    const result = this.dbService.db
      .prepare(
        `UPDATE trips
         SET driver_id = ?, status = 'DRIVER_ASSIGNED', assignment_type = ?,
             eta_minutes = ?, updated_at = ?
         WHERE id = ? AND status = 'SEARCHING_FOR_DRIVER' AND driver_id IS NULL`,
      )
      .run(driverId, assignmentType, etaMinutes, now, tripId);

    if (Number(result.changes) === 0) {
      throw new ConflictException(
        'This ride request was already assigned to another driver or cancelled',
      );
    }

    this.dbService.db
      .prepare('UPDATE drivers SET is_available = 0, updated_at = ? WHERE id = ?')
      .run(now, driverId);

    const updatedTrip = this.tripsService.formatTrip(
      this.dbService.db
        .prepare('SELECT * FROM trips WHERE id = ?')
        .get(tripId) as Record<string, unknown>,
    );

    this.realtimeGateway.emitDriverAssigned(
      tripId,
      trip.customer_id as string,
      updatedTrip,
    );
    this.realtimeGateway.emitTripUpdated(
      tripId,
      trip.customer_id as string,
      updatedTrip,
    );

    if (assignmentType === 'AUTO_ACCEPT') {
      this.realtimeGateway.emitDriverAutoAssigned(driverId, updatedTrip);
      this.createDriverNotification(
        driverId,
        'Smart Auto-Accept Assigned Ride',
        `Ride ${trip.booking_code as string} matched your filters and was assigned.`,
        'RIDE_ASSIGNED',
      );
    }

    await this.notificationsService.sendToUser(
      trip.customer_id as string,
      'Driver Assigned',
      `${driver.full_name as string} (${driver.registration_number as string}) is on the way.`,
      NotificationType.DRIVER_ASSIGNED,
      { tripId },
    );

    const fullRow = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
         FROM trips t JOIN users u ON u.id = t.customer_id WHERE t.id = ?`,
      )
      .get(tripId) as Record<string, unknown>;

    return this.formatRequestForDriver(fullRow, driver);
  }

  rejectRequest(driverId: string, tripId: string, reason?: string) {
    const trip = this.dbService.db
      .prepare('SELECT id FROM trips WHERE id = ?')
      .get(tripId);
    if (!trip) throw new NotFoundException('Ride request not found');

    this.dbService.db
      .prepare(
        `INSERT OR IGNORE INTO driver_request_rejections (id, driver_id, trip_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        driverId,
        tripId,
        reason ?? 'Rejected by driver',
        new Date().toISOString(),
      );

    return { rejected: true, tripId };
  }

  getAutoAcceptPreferences(driverId: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM driver_auto_accept_prefs WHERE driver_id = ?')
      .get(driverId) as Record<string, unknown> | undefined;

    if (!row) {
      return {
        enabled: false,
        minTripKm: 0,
        maxTripKm: 100,
        minFare: 0,
        maxPickupKm: 5,
        preferredPickupArea: null,
        preferredDropArea: null,
        vehicleCategories: null,
        preferredWorkingZone: null,
        consentAcceptedAt: null,
      };
    }

    return {
      enabled: row.enabled === 1,
      minTripKm: Number(row.min_trip_km ?? 0),
      maxTripKm: Number(row.max_trip_km ?? 100),
      minFare: Number(row.min_fare ?? 0),
      maxPickupKm: Number(row.max_pickup_km ?? 5),
      preferredPickupArea: (row.preferred_pickup_area as string | null) ?? null,
      preferredDropArea: (row.preferred_drop_area as string | null) ?? null,
      vehicleCategories: row.vehicle_categories
        ? (JSON.parse(row.vehicle_categories as string) as string[])
        : null,
      preferredWorkingZone:
        (row.preferred_working_zone as string | null) ?? null,
      consentAcceptedAt: (row.consent_accepted_at as string | null) ?? null,
    };
  }

  updateAutoAcceptPreferences(driverId: string, dto: AutoAcceptPrefsDto) {
    if (dto.enabled && !dto.consentAccepted) {
      throw new BadRequestException(
        'Explicit driver consent is required to enable Smart Auto-Accept.',
      );
    }

    const now = new Date().toISOString();
    const existing = this.getAutoAcceptPreferences(driverId);

    this.dbService.db
      .prepare(
        `INSERT INTO driver_auto_accept_prefs (
          driver_id, enabled, min_trip_km, max_trip_km, min_fare, max_pickup_km,
          preferred_pickup_area, preferred_drop_area, vehicle_categories,
          preferred_working_zone, consent_accepted_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(driver_id) DO UPDATE SET
          enabled = excluded.enabled,
          min_trip_km = excluded.min_trip_km,
          max_trip_km = excluded.max_trip_km,
          min_fare = excluded.min_fare,
          max_pickup_km = excluded.max_pickup_km,
          preferred_pickup_area = excluded.preferred_pickup_area,
          preferred_drop_area = excluded.preferred_drop_area,
          vehicle_categories = excluded.vehicle_categories,
          preferred_working_zone = excluded.preferred_working_zone,
          consent_accepted_at = COALESCE(excluded.consent_accepted_at, driver_auto_accept_prefs.consent_accepted_at),
          updated_at = excluded.updated_at`,
      )
      .run(
        driverId,
        dto.enabled ? 1 : 0,
        dto.minTripKm ?? existing.minTripKm,
        dto.maxTripKm ?? existing.maxTripKm,
        dto.minFare ?? existing.minFare,
        dto.maxPickupKm ?? existing.maxPickupKm,
        dto.preferredPickupArea !== undefined
          ? dto.preferredPickupArea
          : existing.preferredPickupArea,
        dto.preferredDropArea !== undefined
          ? dto.preferredDropArea
          : existing.preferredDropArea,
        dto.vehicleCategories
          ? JSON.stringify(dto.vehicleCategories)
          : existing.vehicleCategories
            ? JSON.stringify(existing.vehicleCategories)
            : null,
        dto.preferredWorkingZone !== undefined
          ? dto.preferredWorkingZone
          : existing.preferredWorkingZone,
        dto.enabled ? now : null,
        now,
      );

    return this.getAutoAcceptPreferences(driverId);
  }

  async tryAutoAssignForTrip(tripId: string): Promise<boolean> {
    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown> | undefined;
    if (!trip || trip.status !== TripStatus.SEARCHING_FOR_DRIVER) {
      return false;
    }

    const candidates = this.dbService.db
      .prepare(
        `SELECT d.*, p.min_trip_km, p.max_trip_km, p.min_fare, p.max_pickup_km,
                p.preferred_pickup_area, p.preferred_drop_area, p.vehicle_categories,
                p.preferred_working_zone
         FROM drivers d
         JOIN driver_auto_accept_prefs p ON p.driver_id = d.id
         WHERE d.is_online = 1
           AND d.is_available = 1
           AND d.verification_status = 'APPROVED'
           AND p.enabled = 1`,
      )
      .all() as Array<Record<string, unknown>>;

    const tripDist = Number(trip.distance_km);
    const tripFare = Number(trip.estimated_fare);
    const pickupAddr = (trip.pickup_address as string).toLowerCase();
    const dropAddr = (trip.drop_address as string).toLowerCase();
    const tripCat = trip.vehicle_category as string;

    const matched = candidates
      .filter((d) => {
        if (this.getDriverActiveTripRow(d.id as string)) return false;

        const driverCats: string[] = d.vehicle_categories
          ? JSON.parse(d.vehicle_categories as string)
          : d.service_categories
            ? JSON.parse(d.service_categories as string)
            : [d.vehicle_category as string];
        if (!driverCats.includes(tripCat) && d.vehicle_category !== tripCat) {
          return false;
        }

        if (tripDist < Number(d.min_trip_km ?? 0)) return false;
        if (tripDist > Number(d.max_trip_km ?? 100)) return false;
        if (tripFare < Number(d.min_fare ?? 0)) return false;

        if (
          d.preferred_pickup_area &&
          !pickupAddr.includes((d.preferred_pickup_area as string).toLowerCase())
        ) {
          return false;
        }
        if (
          d.preferred_drop_area &&
          !dropAddr.includes((d.preferred_drop_area as string).toLowerCase())
        ) {
          return false;
        }
        if (
          d.preferred_working_zone &&
          !pickupAddr.includes((d.preferred_working_zone as string).toLowerCase())
        ) {
          return false;
        }

        if (d.current_lat != null && d.current_lng != null) {
          const pickupKm = haversineDistanceKm(
            Number(d.current_lat),
            Number(d.current_lng),
            Number(trip.pickup_lat),
            Number(trip.pickup_lng),
          );
          if (pickupKm > Number(d.max_pickup_km ?? 5)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const distA =
          a.current_lat != null
            ? haversineDistanceKm(
                Number(a.current_lat),
                Number(a.current_lng),
                Number(trip.pickup_lat),
                Number(trip.pickup_lng),
              )
            : 999;
        const distB =
          b.current_lat != null
            ? haversineDistanceKm(
                Number(b.current_lat),
                Number(b.current_lng),
                Number(trip.pickup_lat),
                Number(trip.pickup_lng),
              )
            : 999;
        return distA - distB;
      });

    for (const candidate of matched) {
      try {
        await this.acceptRequest(
          candidate.id as string,
          tripId,
          'AUTO_ACCEPT',
        );
        return true;
      } catch {
        // Another concurrent assignment may have occurred; try next candidate
      }
    }
    return false;
  }

  async transitionDriverTrip(
    driverId: string,
    tripId: string,
    nextStatus: TripStatus,
    startOtp?: string,
  ) {
    const updated = await this.tripsService.driverTransitionStatus(
      tripId,
      driverId,
      nextStatus,
      startOtp,
    );

    if (nextStatus === TripStatus.TRIP_COMPLETED) {
      this.recordTripCompletionLedger(driverId, tripId);
    }

    const row = this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
         FROM trips t JOIN users u ON u.id = t.customer_id WHERE t.id = ?`,
      )
      .get(tripId) as Record<string, unknown>;
    const driver = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown>;

    return {
      ...this.formatRequestForDriver(row, driver),
      customerTrip: updated,
    };
  }

  private recordTripCompletionLedger(driverId: string, tripId: string): void {
    const existingLedger = this.dbService.db
      .prepare(
        "SELECT id FROM driver_wallet_txns WHERE trip_id = ? AND driver_id = ? AND txn_type = 'RIDE_EARNING'",
      )
      .get(tripId, driverId);
    if (existingLedger) return;

    const trip = this.dbService.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as Record<string, unknown>;
    const grossFare = Number(trip.final_fare ?? trip.estimated_fare);
    const activeSub = this.subscriptionsService.getActiveSubscription(driverId);
    const feePercent = activeSub.platformFeePercent;
    const platformFee =
      Math.round(((grossFare * feePercent) / 100) * 100) / 100;
    const now = new Date().toISOString();

    this.dbService.db
      .prepare(
        `UPDATE drivers SET completed_rides_count = completed_rides_count + 1, updated_at = ? WHERE id = ?`,
      )
      .run(now, driverId);

    this.dbService.db
      .prepare(
        `INSERT INTO driver_wallet_txns (id, driver_id, trip_id, txn_type, direction, amount, description, status, created_at)
         VALUES (?, ?, ?, 'RIDE_EARNING', 'CREDIT', ?, ?, 'COMPLETED', ?)`,
      )
      .run(
        uuidv4(),
        driverId,
        tripId,
        grossFare,
        `Ride ${trip.booking_code as string} (${trip.payment_method as string})`,
        now,
      );

    if (platformFee > 0) {
      this.dbService.db
        .prepare(
          `INSERT INTO driver_wallet_txns (id, driver_id, trip_id, txn_type, direction, amount, description, status, created_at)
           VALUES (?, ?, ?, 'PLATFORM_FEE', 'DEBIT', ?, ?, 'COMPLETED', ?)`,
        )
        .run(
          uuidv4(),
          driverId,
          tripId,
          platformFee,
          `Platform fee (${feePercent}%) on ${trip.booking_code as string}`,
          now,
        );
    }

    if (trip.payment_method === PaymentMethod.CASH) {
      this.dbService.db
        .prepare(
          `INSERT INTO driver_wallet_txns (id, driver_id, trip_id, txn_type, direction, amount, description, status, created_at)
           VALUES (?, ?, ?, 'CASH_COLLECTED', 'DEBIT', ?, ?, 'COMPLETED', ?)`,
        )
        .run(
          uuidv4(),
          driverId,
          tripId,
          grossFare,
          `Cash collected directly for ${trip.booking_code as string}`,
          now,
        );
    }

    const netEarned = Math.round((grossFare - platformFee) * 100) / 100;
    this.createDriverNotification(
      driverId,
      'Ride Completed & Earnings Credited',
      `Earned ₹${netEarned} (Fare ₹${grossFare}, Fee ₹${platformFee}) for ${trip.booking_code as string}.`,
      'EARNINGS',
    );
  }

  getEarnings(driverId: string) {
    const completedTrips = this.dbService.db
      .prepare(
        `SELECT id, booking_code, final_fare, estimated_fare, payment_method, completed_at, distance_km
         FROM trips WHERE driver_id = ? AND status = 'TRIP_COMPLETED'
         ORDER BY completed_at DESC`,
      )
      .all(driverId) as Array<Record<string, unknown>>;

    const txns = this.dbService.db
      .prepare('SELECT * FROM driver_wallet_txns WHERE driver_id = ?')
      .all(driverId) as Array<Record<string, unknown>>;

    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);
    const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const monthAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    let todayEarnings = 0;
    let todayRides = 0;
    let weeklyEarnings = 0;
    let monthlyEarnings = 0;
    let cashCollections = 0;
    let onlinePayments = 0;

    for (const t of completedTrips) {
      const fare = Number(t.final_fare ?? t.estimated_fare);
      const completedAt = (t.completed_at as string) ?? '';
      const ts = completedAt ? new Date(completedAt).getTime() : 0;

      if (completedAt.startsWith(todayPrefix)) {
        todayEarnings += fare;
        todayRides += 1;
      }
      if (ts >= weekAgo) weeklyEarnings += fare;
      if (ts >= monthAgo) monthlyEarnings += fare;

      if (t.payment_method === PaymentMethod.CASH) {
        cashCollections += fare;
      } else {
        onlinePayments += fare;
      }
    }

    const platformFees = txns
      .filter((x) => x.txn_type === 'PLATFORM_FEE')
      .reduce((acc, x) => acc + Number(x.amount), 0);
    const subscriptionDeductions = txns
      .filter((x) => x.txn_type === 'SUBSCRIPTION_PAYMENT')
      .reduce((acc, x) => acc + Number(x.amount), 0);
    const settlements = txns
      .filter((x) => x.txn_type === 'SETTLEMENT')
      .reduce((acc, x) => acc + Number(x.amount), 0);

    const grossTotal = cashCollections + onlinePayments;
    const netPayable =
      Math.round((onlinePayments - platformFees - settlements) * 100) / 100;

    // 7-day chart buckets
    const dailySeries: Array<{ date: string; earnings: number; rides: number }> =
      [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const dayTrips = completedTrips.filter((t) =>
        ((t.completed_at as string) ?? '').startsWith(key),
      );
      dailySeries.push({
        date: key,
        earnings: dayTrips.reduce(
          (acc, t) => acc + Number(t.final_fare ?? t.estimated_fare),
          0,
        ),
        rides: dayTrips.length,
      });
    }

    return {
      todayEarnings: Math.round(todayEarnings * 100) / 100,
      todayRides,
      weeklyEarnings: Math.round(weeklyEarnings * 100) / 100,
      monthlyEarnings: Math.round(monthlyEarnings * 100) / 100,
      totalCompletedRides: completedTrips.length,
      grossEarnings: Math.round(grossTotal * 100) / 100,
      cashCollections: Math.round(cashCollections * 100) / 100,
      onlinePayments: Math.round(onlinePayments * 100) / 100,
      platformFees: Math.round(platformFees * 100) / 100,
      subscriptionDeductions: Math.round(subscriptionDeductions * 100) / 100,
      netPayableEarnings: netPayable,
      dailySeries,
      statements: completedTrips.slice(0, 30).map((t) => ({
        tripId: t.id,
        bookingCode: t.booking_code,
        fare: Number(t.final_fare ?? t.estimated_fare),
        paymentMethod: t.payment_method,
        distanceKm: t.distance_km,
        completedAt: t.completed_at,
      })),
      payoutHistory: txns
        .filter((x) => x.txn_type === 'SETTLEMENT')
        .map((x) => ({
          id: x.id,
          amount: Number(x.amount),
          status: x.status,
          description: x.description,
          createdAt: x.created_at,
        })),
    };
  }

  getWallet(driverId: string) {
    const txns = this.dbService.db
      .prepare(
        'SELECT * FROM driver_wallet_txns WHERE driver_id = ? ORDER BY created_at DESC LIMIT 100',
      )
      .all(driverId) as Array<Record<string, unknown>>;

    let credits = 0;
    let debits = 0;
    let cashCollected = 0;
    let digitalPayments = 0;
    let platformCharges = 0;
    let subscriptionPayments = 0;
    let refunds = 0;
    let settlements = 0;

    for (const x of txns) {
      const amt = Number(x.amount);
      if (x.direction === 'CREDIT') credits += amt;
      else debits += amt;

      if (x.txn_type === 'RIDE_EARNING') {
        if ((x.description as string).includes('(CASH)')) cashCollected += amt;
        else digitalPayments += amt;
      } else if (x.txn_type === 'PLATFORM_FEE') {
        platformCharges += amt;
      } else if (x.txn_type === 'SUBSCRIPTION_PAYMENT') {
        subscriptionPayments += amt;
      } else if (x.txn_type === 'REFUND') {
        refunds += amt;
      } else if (x.txn_type === 'SETTLEMENT') {
        settlements += amt;
      }
    }

    return {
      availableBalance: Math.round((credits - debits) * 100) / 100,
      cashCollected: Math.round(cashCollected * 100) / 100,
      digitalPayments: Math.round(digitalPayments * 100) / 100,
      platformCharges: Math.round(platformCharges * 100) / 100,
      subscriptionPayments: Math.round(subscriptionPayments * 100) / 100,
      refunds: Math.round(refunds * 100) / 100,
      settlements: Math.round(settlements * 100) / 100,
      transactions: txns.map((x) => ({
        id: x.id,
        tripId: x.trip_id,
        subscriptionId: x.subscription_id,
        txnType: x.txn_type,
        direction: x.direction,
        amount: Number(x.amount),
        description: x.description,
        status: x.status,
        createdAt: x.created_at,
      })),
    };
  }

  async triggerSos(driverId: string, dto: DriverSosDto) {
    const config = loadConfig();
    const id = uuidv4();
    const ticketId = uuidv4();
    const now = new Date().toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO driver_support_tickets (id, driver_id, trip_id, category, subject, description, status, created_at, updated_at)
         VALUES (?, ?, ?, 'SAFETY_SOS', 'DRIVER EMERGENCY SOS', ?, 'ESCALATED', ?, ?)`,
      )
      .run(
        ticketId,
        driverId,
        dto.tripId ?? null,
        `Driver SOS at (${dto.lat ?? 'unknown'}, ${dto.lng ?? 'unknown'}). Notes: ${dto.notes ?? 'None'}`,
        now,
        now,
      );

    if (config.safetyAlertWebhookUrl) {
      try {
        await fetch(config.safetyAlertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            alertId: id,
            role: 'DRIVER',
            driverId,
            tripId: dto.tripId ?? null,
            lat: dto.lat ?? null,
            lng: dto.lng ?? null,
            notes: dto.notes ?? null,
            triggeredAt: now,
          }),
        });
      } catch (err) {
        this.logger.error('Failed to deliver driver SOS webhook', err);
      }
    }

    return {
      alertId: id,
      ticketId,
      status: 'DISPATCHED_TO_RIDS_SAFETY_DESK',
      safetySupportPhone: config.safetySupportPhone,
      nationalEmergencyNumber: '112',
      disclaimer:
        'Alert delivered to RIDS Safety Operations Desk. Dial 112 for immediate police/medical response.',
      createdAt: now,
    };
  }

  createSupportTicket(driverId: string, dto: DriverSupportTicketDto) {
    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO driver_support_tickets (id, driver_id, trip_id, category, subject, description, evidence_url, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
      )
      .run(
        id,
        driverId,
        dto.tripId ?? null,
        dto.category.trim(),
        dto.subject.trim(),
        dto.description.trim(),
        dto.evidenceUrl ?? null,
        now,
        now,
      );

    return {
      id,
      tripId: dto.tripId ?? null,
      category: dto.category.trim(),
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      evidenceUrl: dto.evidenceUrl ?? null,
      status: 'OPEN',
      createdAt: now,
    };
  }

  listSupportTickets(driverId: string) {
    const rows = this.dbService.db
      .prepare(
        'SELECT * FROM driver_support_tickets WHERE driver_id = ? ORDER BY created_at DESC LIMIT 50',
      )
      .all(driverId) as Array<Record<string, unknown>>;
    return {
      tickets: rows.map((r) => ({
        id: r.id,
        tripId: r.trip_id,
        category: r.category,
        subject: r.subject,
        description: r.description,
        evidenceUrl: r.evidence_url,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  }

  createDriverNotification(
    driverId: string,
    title: string,
    body: string,
    type: string,
  ) {
    const id = uuidv4();
    this.dbService.db
      .prepare(
        `INSERT INTO driver_notifications (id, driver_id, title, body, type, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(id, driverId, title, body, type, new Date().toISOString());
    return id;
  }

  listNotifications(driverId: string) {
    const rows = this.dbService.db
      .prepare(
        'SELECT * FROM driver_notifications WHERE driver_id = ? ORDER BY created_at DESC LIMIT 100',
      )
      .all(driverId) as Array<Record<string, unknown>>;
    const notifications = rows.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      type: r.type,
      isRead: r.is_read === 1,
      createdAt: r.created_at,
    }));
    return {
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    };
  }

  markNotificationRead(driverId: string, id: string) {
    const res = this.dbService.db
      .prepare(
        'UPDATE driver_notifications SET is_read = 1 WHERE id = ? AND driver_id = ?',
      )
      .run(id, driverId);
    return { updated: Number(res.changes) > 0 };
  }

  private getDriverActiveTripRow(
    driverId: string,
  ): Record<string, unknown> | undefined {
    const active = Array.from(ACTIVE_TRIP_STATUSES);
    const placeholders = active.map(() => '?').join(',');
    return this.dbService.db
      .prepare(
        `SELECT t.*, u.full_name as customer_name, u.phone as customer_phone
         FROM trips t JOIN users u ON u.id = t.customer_id
         WHERE t.driver_id = ? AND t.status IN (${placeholders})
         LIMIT 1`,
      )
      .get(driverId, ...active) as Record<string, unknown> | undefined;
  }

  private formatRequestForDriver(
    row: Record<string, unknown>,
    driver: Record<string, unknown>,
  ) {
    let pickupDistanceKm: number | null = null;
    if (driver.current_lat != null && driver.current_lng != null) {
      pickupDistanceKm = Number(
        haversineDistanceKm(
          Number(driver.current_lat),
          Number(driver.current_lng),
          Number(row.pickup_lat),
          Number(row.pickup_lng),
        ).toFixed(2),
      );
    }

    return {
      id: row.id,
      bookingCode: row.booking_code,
      status: row.status,
      assignmentType: row.assignment_type ?? 'MANUAL',
      vehicleCategory: row.vehicle_category,
      customerName: row.customer_name ?? 'RIDS Passenger',
      customerPhone: row.customer_phone ?? null,
      customerRating: 4.9,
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
      pickupDistanceKm,
      distanceKm: row.distance_km,
      durationMin: row.duration_min,
      estimatedFare: Number(row.final_fare ?? row.estimated_fare),
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      startOtp: row.start_otp,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    };
  }
}
