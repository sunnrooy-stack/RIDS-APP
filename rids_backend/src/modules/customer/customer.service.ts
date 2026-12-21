import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { AuthService } from '../auth/auth.service';
import {
  AddEmergencyContactDto,
  CompleteProfileDto,
  SavePlaceDto,
  UpdateProfileDto,
} from './customer.dto';

@Injectable()
export class CustomerService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly authService: AuthService,
  ) {}

  getProfile(userId: string) {
    const row = this.dbService.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new NotFoundException('Customer not found');
    }
    return this.authService.formatUser(row);
  }

  completeProfile(userId: string, dto: CompleteProfileDto) {
    if (!dto.termsAccepted) {
      throw new BadRequestException(
        'Terms and conditions must be accepted to register',
      );
    }

    const existing = this.dbService.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    let referredByUserId = existing.referred_by_user_id as string | null;
    if (dto.referralCodeUsed && !referredByUserId) {
      const referrer = this.dbService.db
        .prepare('SELECT id FROM users WHERE referral_code = ? AND id != ?')
        .get(dto.referralCodeUsed.trim().toUpperCase(), userId) as
        | { id: string }
        | undefined;
      if (referrer) {
        referredByUserId = referrer.id;
        this.dbService.db
          .prepare(
            `INSERT INTO referral_rewards (id, referrer_user_id, referred_user_id, reward_amount, status, created_at)
             VALUES (?, ?, ?, 50, 'PENDING_FIRST_RIDE', ?)`,
          )
          .run(uuidv4(), referrer.id, userId, new Date().toISOString());
      }
    }

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `UPDATE users
         SET full_name = ?, email = ?, photo_url = ?, terms_accepted = 1,
             referred_by_user_id = ?, is_profile_complete = 1, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        dto.fullName.trim(),
        dto.email?.trim() ?? null,
        dto.photoUrl ?? null,
        referredByUserId,
        now,
        userId,
      );

    return this.getProfile(userId);
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    const existing = this.dbService.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `UPDATE users
         SET full_name = ?, email = ?, photo_url = ?, language = ?, fcm_token = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        dto.fullName !== undefined
          ? dto.fullName.trim()
          : (existing.full_name as string | null),
        dto.email !== undefined
          ? dto.email.trim()
          : (existing.email as string | null),
        dto.photoUrl !== undefined
          ? dto.photoUrl
          : (existing.photo_url as string | null),
        dto.language !== undefined
          ? dto.language
          : (existing.language as string),
        dto.fcmToken !== undefined
          ? dto.fcmToken
          : (existing.fcm_token as string | null),
        now,
        userId,
      );

    return this.getProfile(userId);
  }

  getSavedPlaces(userId: string) {
    const rows = this.dbService.db
      .prepare(
        `SELECT id, label, place_type, address, lat, lng, place_id, created_at, updated_at
         FROM saved_places WHERE user_id = ? ORDER BY updated_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      placeType: r.place_type,
      address: r.address,
      lat: r.lat,
      lng: r.lng,
      placeId: r.place_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  savePlace(userId: string, dto: SavePlaceDto) {
    const now = new Date().toISOString();
    if (dto.placeType === 'HOME' || dto.placeType === 'WORK') {
      const existing = this.dbService.db
        .prepare(
          'SELECT id FROM saved_places WHERE user_id = ? AND place_type = ?',
        )
        .get(userId, dto.placeType) as { id: string } | undefined;

      if (existing) {
        this.dbService.db
          .prepare(
            `UPDATE saved_places
             SET label = ?, address = ?, lat = ?, lng = ?, place_id = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            dto.label,
            dto.address,
            dto.lat,
            dto.lng,
            dto.placeId ?? null,
            now,
            existing.id,
          );
        return {
          id: existing.id,
          ...dto,
          updatedAt: now,
        };
      }
    }

    const id = uuidv4();
    this.dbService.db
      .prepare(
        `INSERT INTO saved_places (id, user_id, label, place_type, address, lat, lng, place_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        userId,
        dto.label,
        dto.placeType,
        dto.address,
        dto.lat,
        dto.lng,
        dto.placeId ?? null,
        now,
        now,
      );

    return { id, ...dto, createdAt: now, updatedAt: now };
  }

  deleteSavedPlace(userId: string, placeId: string) {
    const result = this.dbService.db
      .prepare('DELETE FROM saved_places WHERE id = ? AND user_id = ?')
      .run(placeId, userId);
    return { deleted: Number(result.changes) > 0 };
  }

  getEmergencyContacts(userId: string) {
    const rows = this.dbService.db
      .prepare(
        'SELECT id, name, phone, relationship, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at ASC',
      )
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      relationship: r.relationship,
      createdAt: r.created_at,
    }));
  }

  addEmergencyContact(userId: string, dto: AddEmergencyContactDto) {
    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO emergency_contacts (id, user_id, name, phone, relationship, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        userId,
        dto.name.trim(),
        dto.phone.trim(),
        dto.relationship?.trim() ?? null,
        now,
      );
    return {
      id,
      name: dto.name.trim(),
      phone: dto.phone.trim(),
      relationship: dto.relationship?.trim() ?? null,
      createdAt: now,
    };
  }

  deleteEmergencyContact(userId: string, contactId: string) {
    const result = this.dbService.db
      .prepare('DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?')
      .run(contactId, userId);
    return { deleted: Number(result.changes) > 0 };
  }
}
