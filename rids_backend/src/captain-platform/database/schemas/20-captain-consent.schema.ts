import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainConsentDocument = HydratedDocument<CaptainConsent>;

@Schema({ collection: 'captain_consents', timestamps: true })
export class CaptainConsent {
  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: [
      'TERMS_OF_SERVICE',
      'PRIVACY_POLICY',
      'LOCATION_TRACKING',
      'AUTO_ACCEPT_OPT_IN',
      'SUBSCRIPTION_PAYMENT',
      'DATA_DELETION_REQUEST',
      'DATA_EXPORT_REQUEST',
    ],
    required: true,
  })
  consentType!: string;

  @Prop({ type: String, required: true })
  policyVersion!: string;

  @Prop({ type: Boolean, required: true })
  granted!: boolean;

  @Prop({ type: String })
  ipHash?: string;

  @Prop({ type: Date, default: Date.now })
  recordedAt!: Date;
}

export const CaptainConsentSchema = SchemaFactory.createForClass(CaptainConsent);
CaptainConsentSchema.index({ captainUuid: 1, consentType: 1, recordedAt: -1 });
