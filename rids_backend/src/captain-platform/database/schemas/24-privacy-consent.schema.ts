import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PrivacyConsentDocument = HydratedDocument<PrivacyConsentRecord>;

@Schema({ collection: 'privacy_consents', timestamps: true })
export class PrivacyConsentRecord {
  @Prop({ type: String, required: true, unique: true })
  consentUuid!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: ['ACCOUNT_TERMS', 'GPS_WORK_TRACKING', 'KYC_VERIFICATION', 'PAYOUT_BANK_PROCESSING', 'AUTO_ACCEPT_DISPATCH'],
    required: true,
  })
  purposeCode!: string;

  @Prop({ type: String, required: true })
  noticeVersion!: string;

  @Prop({ type: String, required: true })
  noticeSummary!: string;

  @Prop({ type: Boolean, required: true })
  granted!: boolean;

  @Prop({ type: Date })
  withdrawnAt?: Date;

  @Prop({ type: String })
  ipHash?: string;
}

export const PrivacyConsentSchema = SchemaFactory.createForClass(PrivacyConsentRecord);
PrivacyConsentSchema.index({ captainUuid: 1, purposeCode: 1, createdAt: -1 });
