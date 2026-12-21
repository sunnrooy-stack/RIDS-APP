import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainSecurityLogDocument = HydratedDocument<CaptainSecurityLog>;

@Schema({ collection: 'captain_security_logs', timestamps: { createdAt: true, updatedAt: false } })
export class CaptainSecurityLog {
  @Prop({ type: String, required: true, unique: true })
  eventUuid!: string;

  @Prop({ type: String, index: true })
  captainUuid?: string;

  @Prop({
    type: String,
    enum: [
      'AUTH_SUCCESS',
      'AUTH_FAILURE',
      'RBAC_DENIED',
      'CROSS_DB_ISOLATION_BLOCKED',
      'DOCUMENT_URL_SIGNED',
      'DOCUMENT_ACCESS_DENIED',
      'PII_EXPORT_REQUESTED',
      'PRIVACY_ANONYMIZED',
      'GPS_RETENTION_PURGED',
      'ACCOUNT_LOCKED',
    ],
    required: true,
    index: true,
  })
  eventType!: string;

  @Prop({ type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'LOW' })
  severity!: string;

  @Prop({ type: String })
  sourceIpHash?: string;

  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}

export const CaptainSecurityLogSchema = SchemaFactory.createForClass(CaptainSecurityLog);
CaptainSecurityLogSchema.index({ eventType: 1, createdAt: -1 });
CaptainSecurityLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
