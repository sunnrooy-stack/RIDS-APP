import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

// 1. user_security_events
@Schema({ collection: 'user_security_events', timestamps: true })
export class UserSecurityEvent {
  @Prop({ type: String, required: true, unique: true })
  eventId!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, required: true, index: true })
  eventType!: string;

  @Prop({
    type: String,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    default: 'LOW',
    index: true,
  })
  severity!: string;

  @Prop({ type: String, index: true })
  ipHash?: string;

  @Prop({ type: String, index: true })
  deviceId?: string;

  @Prop({ type: String })
  endpoint?: string;

  @Prop({ type: Object, default: {} })
  details!: Record<string, unknown>;
}
export type UserSecurityEventDocument = HydratedDocument<UserSecurityEvent>;
export const UserSecurityEventSchema =
  SchemaFactory.createForClass(UserSecurityEvent);
UserSecurityEventSchema.index({ createdAt: -1, severity: 1 });

// 2. user_login_attempts
@Schema({ collection: 'user_login_attempts', timestamps: true })
export class UserLoginAttempt {
  @Prop({ type: String, required: true, unique: true })
  attemptId!: string;

  @Prop({ type: String, required: true, index: true })
  identifierHash!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, required: true, index: true })
  ipHash!: string;

  @Prop({ type: String, required: true })
  deviceId!: string;

  @Prop({ type: Boolean, required: true, index: true })
  success!: boolean;

  @Prop({ type: String })
  failureReason?: string;

  @Prop({ type: Number, default: 0 })
  riskScore!: number;
}
export type UserLoginAttemptDocument = HydratedDocument<UserLoginAttempt>;
export const UserLoginAttemptSchema =
  SchemaFactory.createForClass(UserLoginAttempt);
UserLoginAttemptSchema.index({ identifierHash: 1, createdAt: -1 });

// 3. user_block_records
@Schema({ collection: 'user_block_records', timestamps: true })
export class UserBlockRecord {
  @Prop({ type: String, required: true, unique: true })
  blockId!: string;

  @Prop({
    type: String,
    enum: ['USER', 'IP', 'DEVICE'],
    required: true,
    index: true,
  })
  subjectType!: 'USER' | 'IP' | 'DEVICE';

  @Prop({ type: String, required: true, index: true })
  subjectKey!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({
    type: String,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    default: 'MEDIUM',
  })
  riskLevel!: string;

  @Prop({ type: Boolean, default: true, index: true })
  active!: boolean;

  @Prop({ type: Date, index: true })
  blockedUntil?: Date;

  @Prop({ type: String, required: true })
  createdBy!: string;

  @Prop({ type: Date })
  liftedAt?: Date;

  @Prop({ type: String })
  liftedBy?: string;
}
export type UserBlockRecordDocument = HydratedDocument<UserBlockRecord>;
export const UserBlockRecordSchema =
  SchemaFactory.createForClass(UserBlockRecord);
UserBlockRecordSchema.index({ subjectType: 1, subjectKey: 1, active: 1 });

// 4. user_device_risk
@Schema({ collection: 'user_device_risk', timestamps: true })
export class UserDeviceRisk {
  @Prop({ type: String, required: true, unique: true, index: true })
  deviceId!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  riskScore!: number;

  @Prop({ type: [String], default: [] })
  flaggedReasons!: string[];

  @Prop({ type: Boolean, default: false, index: true })
  blocked!: boolean;

  @Prop({ type: Date, default: () => new Date() })
  lastEvaluatedAt!: Date;
}
export type UserDeviceRiskDocument = HydratedDocument<UserDeviceRisk>;
export const UserDeviceRiskSchema =
  SchemaFactory.createForClass(UserDeviceRisk);

// 5. user_ip_history
@Schema({ collection: 'user_ip_history', timestamps: true })
export class UserIpHistory {
  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true, index: true })
  ipHash!: string;

  @Prop({ type: String, required: true })
  maskedIp!: string;

  @Prop({ type: Date, default: () => new Date() })
  firstSeenAt!: Date;

  @Prop({ type: Date, default: () => new Date() })
  lastSeenAt!: Date;

  @Prop({ type: Number, default: 1 })
  seenCount!: number;
}
export type UserIpHistoryDocument = HydratedDocument<UserIpHistory>;
export const UserIpHistorySchema = SchemaFactory.createForClass(UserIpHistory);
UserIpHistorySchema.index({ userId: 1, ipHash: 1 }, { unique: true });

// 6. user_access_logs
@Schema({ collection: 'user_access_logs', timestamps: true })
export class UserAccessLog {
  @Prop({ type: String, required: true, unique: true })
  logId!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, required: true })
  method!: string;

  @Prop({ type: String, required: true, index: true })
  path!: string;

  @Prop({ type: Number, required: true, index: true })
  statusCode!: number;

  @Prop({ type: Number, default: 0 })
  latencyMs!: number;

  @Prop({ type: String, required: true })
  ipHash!: string;

  @Prop({ type: String })
  deviceId?: string;
}
export type UserAccessLogDocument = HydratedDocument<UserAccessLog>;
export const UserAccessLogSchema = SchemaFactory.createForClass(UserAccessLog);
UserAccessLogSchema.index({ createdAt: -1 });

// 7. user_audit_logs
@Schema({ collection: 'user_audit_logs', timestamps: true })
export class UserAuditLog {
  @Prop({ type: String, required: true, unique: true })
  auditId!: string;

  @Prop({ type: String, required: true, index: true })
  actorId!: string;

  @Prop({ type: String, required: true })
  actorType!: string;

  @Prop({ type: String, required: true, index: true })
  action!: string;

  @Prop({ type: String, required: true, index: true })
  targetUserId!: string;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String })
  beforeHash?: string;

  @Prop({ type: String })
  afterHash?: string;
}
export type UserAuditLogDocument = HydratedDocument<UserAuditLog>;
export const UserAuditLogSchema = SchemaFactory.createForClass(UserAuditLog);
UserAuditLogSchema.index({ targetUserId: 1, createdAt: -1 });

// 8. suspicious_user_activity
@Schema({ collection: 'suspicious_user_activity', timestamps: true })
export class SuspiciousUserActivity {
  @Prop({ type: String, required: true, unique: true })
  alertId!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, required: true, index: true })
  pattern!: string;

  @Prop({ type: Number, required: true, min: 0, max: 100 })
  riskScore!: number;

  @Prop({ type: Object, default: {} })
  details!: Record<string, unknown>;

  @Prop({ type: Boolean, default: false, index: true })
  reviewed!: boolean;

  @Prop({ type: String })
  resolution?: string;
}
export type SuspiciousUserActivityDocument =
  HydratedDocument<SuspiciousUserActivity>;
export const SuspiciousUserActivitySchema = SchemaFactory.createForClass(
  SuspiciousUserActivity,
);

// 9. user_rate_limit_events
@Schema({ collection: 'user_rate_limit_events', timestamps: true })
export class UserRateLimitEvent {
  @Prop({ type: String, required: true, unique: true })
  eventId!: string;

  @Prop({ type: String, required: true, index: true })
  subjectKey!: string;

  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String, index: true })
  ipHash?: string;

  @Prop({ type: String, index: true })
  deviceId?: string;

  @Prop({ type: String, required: true, index: true })
  policy!: string;

  @Prop({ type: String, required: true })
  algorithm!: string;

  @Prop({ type: String, required: true })
  endpoint!: string;

  @Prop({ type: Boolean, default: true, index: true })
  blocked!: boolean;
}
export type UserRateLimitEventDocument = HydratedDocument<UserRateLimitEvent>;
export const UserRateLimitEventSchema =
  SchemaFactory.createForClass(UserRateLimitEvent);

// 10. security_incidents
@Schema({ collection: 'security_incidents', timestamps: true })
export class SecurityIncidentRecord {
  @Prop({ type: String, required: true, unique: true })
  incidentId!: string;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({
    type: String,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    required: true,
    index: true,
  })
  severity!: string;

  @Prop({
    type: String,
    enum: ['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED'],
    default: 'OPEN',
    index: true,
  })
  status!: string;

  @Prop({ type: [String], default: [] })
  affectedUserIds!: string[];

  @Prop({ type: String, required: true })
  summary!: string;

  @Prop({ type: Date, default: () => new Date() })
  detectedAt!: Date;

  @Prop({ type: Date })
  resolvedAt?: Date;
}
export type SecurityIncidentRecordDocument =
  HydratedDocument<SecurityIncidentRecord>;
export const SecurityIncidentRecordSchema = SchemaFactory.createForClass(
  SecurityIncidentRecord,
);

export const SECURITY_DB_MODELS = [
  { name: UserSecurityEvent.name, schema: UserSecurityEventSchema },
  { name: UserLoginAttempt.name, schema: UserLoginAttemptSchema },
  { name: UserBlockRecord.name, schema: UserBlockRecordSchema },
  { name: UserDeviceRisk.name, schema: UserDeviceRiskSchema },
  { name: UserIpHistory.name, schema: UserIpHistorySchema },
  { name: UserAccessLog.name, schema: UserAccessLogSchema },
  { name: UserAuditLog.name, schema: UserAuditLogSchema },
  { name: SuspiciousUserActivity.name, schema: SuspiciousUserActivitySchema },
  { name: UserRateLimitEvent.name, schema: UserRateLimitEventSchema },
  { name: SecurityIncidentRecord.name, schema: SecurityIncidentRecordSchema },
];
