import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CaptainSubscriptionDocument = HydratedDocument<CaptainSubscription>;

@Schema({ collection: 'captain_subscriptions', timestamps: true })
export class CaptainSubscription {
  @Prop({ type: String, required: true, unique: true })
  subscriptionUuid!: string;

  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, enum: ['FREE', 'DAILY_PRO', 'MONTHLY_PRO'], required: true })
  planCode!: string;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  amountInr!: Types.Decimal128;

  @Prop({ type: String, required: true })
  gatewayOrderId!: string;

  @Prop({ type: String })
  gatewayPaymentId?: string;

  @Prop({ type: Boolean, default: false })
  serverVerified!: boolean;

  @Prop({ type: Boolean, default: false })
  explicitRenewalConsent!: boolean;

  @Prop({ type: String, enum: ['PENDING', 'ACTIVE', 'EXPIRED', 'FAILED', 'REFUNDED'], default: 'PENDING', index: true })
  status!: string;

  @Prop({ type: Date })
  startsAt?: Date;

  @Prop({ type: Date, index: true })
  expiresAt?: Date;
}

export const CaptainSubscriptionSchema = SchemaFactory.createForClass(CaptainSubscription);
CaptainSubscriptionSchema.index({ captainUuid: 1, status: 1, expiresAt: -1 });
