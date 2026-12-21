import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { haversineDistanceKm } from '../../common/geo.util';
import { VehicleCategory } from '../../common/enums';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

export interface RegisterDriverInput {
  id: string;
  fullName: string;
  phone: string;
  photoUrl?: string;
  vehicleCategory: VehicleCategory;
  vehicleModel: string;
  vehicleColor: string;
  registrationNumber: string;
}

export interface UpdateDriverLocationInput {
  driverId: string;
  lat: number;
  lng: number;
  heading?: number;
  isOnline: boolean;
  isAvailable: boolean;
  locationSharingEnabled: boolean;
  activeTripId?: string;
  etaMinutes?: number;
}

@Injectable()
export class DriversService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  registerOrUpdateDriver(input: RegisterDriverInput) {
    const now = new Date().toISOString();
    const existing = this.dbService.db
      .prepare('SELECT id FROM drivers WHERE id = ?')
      .get(input.id) as { id: string } | undefined;

    if (existing) {
      this.dbService.db
        .prepare(
          `UPDATE drivers SET full_name = ?, phone = ?, photo_url = ?, vehicle_category = ?,
           vehicle_model = ?, vehicle_color = ?, registration_number = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.fullName,
          input.phone,
          input.photoUrl ?? null,
          input.vehicleCategory,
          input.vehicleModel,
          input.vehicleColor,
          input.registrationNumber,
          now,
          input.id,
        );
    } else {
      this.dbService.db
        .prepare(
          `INSERT INTO drivers (id, full_name, phone, photo_url, rating, rating_count,
           vehicle_category, vehicle_model, vehicle_color, registration_number,
           is_online, is_available, location_sharing_enabled, verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, 5.0, 0, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?)`,
        )
        .run(
          input.id,
          input.fullName,
          input.phone,
          input.photoUrl ?? null,
          input.vehicleCategory,
          input.vehicleModel,
          input.vehicleColor,
          input.registrationNumber,
          now,
          now,
        );
    }

    return this.getDriverById(input.id);
  }

  updateDriverLocation(input: UpdateDriverLocationInput) {
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `UPDATE drivers
         SET current_lat = ?, current_lng = ?, heading = ?, is_online = ?,
             is_available = ?, location_sharing_enabled = ?, last_location_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.lat,
        input.lng,
        input.heading ?? 0,
        input.isOnline ? 1 : 0,
        input.isAvailable ? 1 : 0,
        input.locationSharingEnabled ? 1 : 0,
        now,
        now,
        input.driverId,
      );

    if (input.activeTripId && input.etaMinutes !== undefined) {
      this.dbService.db
        .prepare('UPDATE trips SET eta_minutes = ?, updated_at = ? WHERE id = ?')
        .run(input.etaMinutes, now, input.activeTripId);
    }

    if (input.locationSharingEnabled || input.activeTripId) {
      this.realtimeGateway.emitDriverLocation(input.activeTripId ?? null, {
        driverId: input.driverId,
        lat: input.lat,
        lng: input.lng,
        heading: input.heading ?? 0,
        etaMinutes: input.etaMinutes ?? null,
        updatedAt: now,
      });
    }

    return { updated: true, updatedAt: now };
  }

  getNearbyDrivers(
    lat: number,
    lng: number,
    radiusKm = 5,
    vehicleCategory?: VehicleCategory,
  ) {
    const staleThreshold = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const rows = this.dbService.db
      .prepare(
        `SELECT id, full_name, rating, vehicle_category, vehicle_model, vehicle_color,
                registration_number, current_lat, current_lng, heading, last_location_at
         FROM drivers
         WHERE is_online = 1
           AND is_available = 1
           AND location_sharing_enabled = 1
           AND current_lat IS NOT NULL
           AND current_lng IS NOT NULL
           AND (last_location_at IS NULL OR last_location_at >= ?)
           ${vehicleCategory ? 'AND vehicle_category = ?' : ''}`,
      )
      .all(
        ...(vehicleCategory ? [staleThreshold, vehicleCategory] : [staleThreshold]),
      ) as Array<Record<string, unknown>>;

    return rows
      .map((d) => {
        const dist = haversineDistanceKm(
          lat,
          lng,
          Number(d.current_lat),
          Number(d.current_lng),
        );
        return {
          id: d.id,
          vehicleCategory: d.vehicle_category as VehicleCategory,
          lat: Number(d.current_lat),
          lng: Number(d.current_lng),
          heading: Number(d.heading ?? 0),
          distanceKm: Number(dist.toFixed(2)),
          etaMinutes: Math.max(2, Math.ceil(dist * 2.8)),
          lastLocationAt: d.last_location_at,
        };
      })
      .filter((d) => d.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }

  getDriverById(driverId: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE id = ?')
      .get(driverId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: row.id,
      fullName: row.full_name,
      phone: row.phone,
      photoUrl: row.photo_url,
      rating: Number(row.rating),
      ratingCount: Number(row.rating_count),
      vehicleCategory: row.vehicle_category,
      vehicleModel: row.vehicle_model,
      vehicleColor: row.vehicle_color,
      registrationNumber: row.registration_number,
      verified: row.verified === 1,
      currentLat: row.current_lat,
      currentLng: row.current_lng,
      heading: row.heading,
      lastLocationAt: row.last_location_at,
    };
  }
}
