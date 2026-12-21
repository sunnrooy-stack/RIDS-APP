import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainAuditLogDocument = HydratedDocument<CaptainAuditLog>;

@Schema({ collection: 'captain_audit_logs', timestamps: { createdAt: true, updatedAt: false } })
export class CaptainAuditLog {
  @Prop({ type: String, required: true, unique: true })
  auditUuid!: string;

  @Prop({ type: String, required: true, index: true })
  actorUuid!: string;

  @Prop({ type: String, required: true })
  actorRole!: string;

  @Prop({ type: String, required: true, index: true })
  action!: string;

  @Prop({ type: String, required: true })
  collectionName!: string;

  @Prop({ type: String, index: true })
  targetUuid?: string;

  @Prop({ type: String, default: 'SUCCESS' })
  outcome!: string;

  @Prop({ type: String })
  requestId?: string;

  @Prop({ type: String, default: 'rids-captain-backend' })
  sourceSystem!: string;

  @Prop({ type: String, default: 'IN-MUMBAI' })
  jurisdiction!: string;

  @Prop({ type: Object })
  diffSummary?: Record<string, unknown>;

  @Prop({ type: Date })
  expiresAt?: Date;
}

export const CaptainAuditLogSchema = SchemaFactory.createForClass(CaptainAuditLog);
CaptainAuditLogSchema.index({ collectionName: 1, createdAt: -1 });
CaptainAuditLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

for (const hook of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany'] as const) {
  CaptainAuditLogSchema.pre(hook, function () {
    throw new Error('IMMUTABILITY VIOLATION: captain_audit_logs is strictly append-only.');
  });
}
