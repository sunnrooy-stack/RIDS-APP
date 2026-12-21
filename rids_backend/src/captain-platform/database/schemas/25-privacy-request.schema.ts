import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PrivacyRequestDocument = HydratedDocument<PrivacyRequestRecord>;

@Schema({ collection: 'privacy_requests', timestamps: true })
export class PrivacyRequestRecord {
  @Prop({ type: String, required: true, unique: true })
  requestUuid!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: ['ACCESS', 'CORRECTION', 'ERASURE', 'PORTABILITY', 'GRIEVANCE', 'CONSENT_WITHDRAWAL'],
    required: true,
  })
  requestType!: string;

  @Prop({ type: String, required: true, maxlength: 1000 })
  details!: string;

  @Prop({ type: String, enum: ['SUBMITTED', 'VERIFIED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'], default: 'SUBMITTED', index: true })
  status!: string;

  @Prop({ type: String })
  grievanceOfficerUuid?: string;

  @Prop({ type: Date, required: true })
  slaDueAt!: Date;

  @Prop({ type: Date })
  completedAt?: Date;
}

export const PrivacyRequestSchema = SchemaFactory.createForClass(PrivacyRequestRecord);
PrivacyRequestSchema.index({ captainUuid: 1, requestType: 1, createdAt: -1 });
