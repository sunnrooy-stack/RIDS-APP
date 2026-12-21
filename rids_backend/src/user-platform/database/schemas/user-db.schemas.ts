import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export enum UserAccountStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  PENDING_DELETION = 'PENDING_DELETION',
  DELETED = 'DELETED',
}

// 1. users
@Schema({ collection: 'users', timestamps: true })
export class UserRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  phoneHash!: string;

  @Prop({ type: String, required: true })
  phoneEncrypted!: string;

  @Prop({ type: String, required: true })
  phoneMasked!: string;

  @Prop({ type: String, index: true, sparse: true })
  emailHash?: string;

  @Prop({ type: String })
  emailEncrypted?: string;

  @Prop({ type: String })
  emailMasked?: string;

  @Prop({ type: String })
  passwordHash?: string;

  @Prop({
    type: String,
    enum: Object.values(UserAccountStatus),
    default: UserAccountStatus.ACTIVE,
    index: true,
  })
  status!: UserAccountStatus;

  @Prop({ type: Boolean, default: false })
  phoneVerified!: boolean;

  @Prop({ type: Boolean, default: false })
  emailVerified!: boolean;

  @Prop({ type: [String], default: ['CAPTAIN_USER'] })
  roles!: string[];

  @Prop({ type: Number, default: 1 })
  tokenVersion!: number;

  @Prop({ type: Boolean, default: false, index: true })
  online!: boolean;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: String })
  suspensionReason?: string;

  @Prop({ type: Date })
  deletionRequestedAt?: Date;
}
export type UserRecordDocument = HydratedDocument<UserRecord>;
export const UserRecordSchema = SchemaFactory.createForClass(UserRecord);
UserRecordSchema.index({ status: 1, online: 1 });

// 2. user_profiles
@Schema({ collection: 'user_profiles', timestamps: true })
export class UserProfileRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true })
  fullNameEncrypted!: string;

  @Prop({ type: String, required: true, maxlength: 80 })
  displayName!: string;

  @Prop({ type: String })
  avatarUrl?: string;

  @Prop({ type: String, maxlength: 280 })
  bio?: string;

  @Prop({ type: String })
  city?: string;

  @Prop({ type: String })
  vehicleCategory?: string;

  @Prop({ type: String })
  dateOfBirthEncrypted?: string;

  @Prop({ type: String, default: 'PENDING' })
  kycStatus!: string;
}
export type UserProfileRecordDocument = HydratedDocument<UserProfileRecord>;
export const UserProfileRecordSchema =
  SchemaFactory.createForClass(UserProfileRecord);

// 3. user_devices
@Schema({ collection: 'user_devices', timestamps: true })
export class UserDeviceRecord {
  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true })
  deviceId!: string;

  @Prop({ type: String, default: 'Android Device' })
  deviceName!: string;

  @Prop({ type: String, default: 'android' })
  platform!: string;

  @Prop({ type: String })
  appVersion?: string;

  @Prop({ type: String })
  pushToken?: string;

  @Prop({ type: Boolean, default: true })
  trusted!: boolean;

  @Prop({ type: Date, default: () => new Date() })
  lastSeenAt!: Date;
}
export type UserDeviceRecordDocument = HydratedDocument<UserDeviceRecord>;
export const UserDeviceRecordSchema =
  SchemaFactory.createForClass(UserDeviceRecord);
UserDeviceRecordSchema.index({ userId: 1, deviceId: 1 }, { unique: true });

// 4. user_sessions
@Schema({ collection: 'user_sessions', timestamps: true })
export class UserSessionRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  sessionId!: string;

  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true, index: true })
  deviceId!: string;

  @Prop({ type: String, required: true, index: true })
  refreshTokenHash!: string;

  @Prop({ type: String, required: true })
  ipHash!: string;

  @Prop({ type: String })
  userAgent?: string;

  @Prop({ type: Boolean, default: false, index: true })
  revoked!: boolean;

  @Prop({ type: String })
  revokedReason?: string;

  @Prop({ type: Date, required: true, index: { expires: 0 } })
  expiresAt!: Date;

  @Prop({ type: Date, default: () => new Date() })
  lastActivityAt!: Date;
}
export type UserSessionRecordDocument = HydratedDocument<UserSessionRecord>;
export const UserSessionRecordSchema =
  SchemaFactory.createForClass(UserSessionRecord);
UserSessionRecordSchema.index({ userId: 1, revoked: 1, createdAt: -1 });

// 5. user_preferences
@Schema({ collection: 'user_preferences', timestamps: true })
export class UserPreferenceRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  userId!: string;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({ type: String, default: 'INR' })
  currency!: string;

  @Prop({ type: [String], default: ['BIKE', 'AUTO', 'MINI_CAB'] })
  preferredCategories!: string[];

  @Prop({ type: Boolean, default: true })
  notificationsEnabled!: boolean;

  @Prop({ type: Boolean, default: false })
  autoAcceptDefault!: boolean;
}
export type UserPreferenceRecordDocument =
  HydratedDocument<UserPreferenceRecord>;
export const UserPreferenceRecordSchema =
  SchemaFactory.createForClass(UserPreferenceRecord);

// 6. user_addresses
@Schema({ collection: 'user_addresses', timestamps: true })
export class UserAddressRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  addressId!: string;

  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, enum: ['HOME', 'WORK', 'OTHER'], default: 'HOME' })
  label!: string;

  @Prop({ type: String, required: true })
  addressEncrypted!: string;

  @Prop({ type: Number })
  lat?: number;

  @Prop({ type: Number })
  lng?: number;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;
}
export type UserAddressRecordDocument = HydratedDocument<UserAddressRecord>;
export const UserAddressRecordSchema =
  SchemaFactory.createForClass(UserAddressRecord);

// 7. user_activity
@Schema({ collection: 'user_activity', timestamps: true })
export class UserActivityRecord {
  @Prop({ type: String, required: true, unique: true })
  activityId!: string;

  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String })
  sessionId?: string;

  @Prop({ type: String, required: true, index: true })
  action!: string;

  @Prop({ type: String, required: true })
  resource!: string;

  @Prop({ type: String })
  ipHash?: string;

  @Prop({ type: String })
  deviceId?: string;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}
export type UserActivityRecordDocument = HydratedDocument<UserActivityRecord>;
export const UserActivityRecordSchema =
  SchemaFactory.createForClass(UserActivityRecord);
UserActivityRecordSchema.index({ userId: 1, createdAt: -1 });

// 8. user_roles
@Schema({ collection: 'user_roles', timestamps: true })
export class UserRoleRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  roleName!: string;

  @Prop({ type: String, required: true })
  description!: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ type: Boolean, default: true })
  isSystem!: boolean;
}
export type UserRoleRecordDocument = HydratedDocument<UserRoleRecord>;
export const UserRoleRecordSchema =
  SchemaFactory.createForClass(UserRoleRecord);

// 9. user_permissions
@Schema({ collection: 'user_permissions', timestamps: true })
export class UserPermissionRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  permissionKey!: string;

  @Prop({ type: String, required: true })
  resource!: string;

  @Prop({ type: String, required: true })
  action!: string;

  @Prop({ type: String, required: true })
  description!: string;
}
export type UserPermissionRecordDocument =
  HydratedDocument<UserPermissionRecord>;
export const UserPermissionRecordSchema =
  SchemaFactory.createForClass(UserPermissionRecord);

// 10. user_settings
@Schema({ collection: 'user_settings', timestamps: true })
export class UserSettingRecord {
  @Prop({ type: String, required: true, unique: true, index: true })
  userId!: string;

  @Prop({ type: Boolean, default: false })
  mfaEnabled!: boolean;

  @Prop({ type: Number, default: 5, min: 1, max: 10 })
  concurrentSessionLimit!: number;

  @Prop({ type: Boolean, default: true })
  loginAlertsEnabled!: boolean;

  @Prop({ type: String, default: 'DPDP-2025-v1' })
  privacyConsentVersion!: string;
}
export type UserSettingRecordDocument = HydratedDocument<UserSettingRecord>;
export const UserSettingRecordSchema =
  SchemaFactory.createForClass(UserSettingRecord);

// 11. user_status_history
@Schema({ collection: 'user_status_history', timestamps: true })
export class UserStatusHistoryRecord {
  @Prop({ type: String, required: true, unique: true })
  historyId!: string;

  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true })
  previousStatus!: string;

  @Prop({ type: String, required: true })
  newStatus!: string;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String, required: true })
  changedBy!: string;
}
export type UserStatusHistoryRecordDocument =
  HydratedDocument<UserStatusHistoryRecord>;
export const UserStatusHistoryRecordSchema = SchemaFactory.createForClass(
  UserStatusHistoryRecord,
);
UserStatusHistoryRecordSchema.index({ userId: 1, createdAt: -1 });

export const USER_DB_MODELS = [
  { name: UserRecord.name, schema: UserRecordSchema },
  { name: UserProfileRecord.name, schema: UserProfileRecordSchema },
  { name: UserDeviceRecord.name, schema: UserDeviceRecordSchema },
  { name: UserSessionRecord.name, schema: UserSessionRecordSchema },
  { name: UserPreferenceRecord.name, schema: UserPreferenceRecordSchema },
  { name: UserAddressRecord.name, schema: UserAddressRecordSchema },
  { name: UserActivityRecord.name, schema: UserActivityRecordSchema },
  { name: UserRoleRecord.name, schema: UserRoleRecordSchema },
  { name: UserPermissionRecord.name, schema: UserPermissionRecordSchema },
  { name: UserSettingRecord.name, schema: UserSettingRecordSchema },
  { name: UserStatusHistoryRecord.name, schema: UserStatusHistoryRecordSchema },
];
