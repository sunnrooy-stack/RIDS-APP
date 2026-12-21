import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CaptainEarningsDocument = HydratedDocument<CaptainEarnings>;

@Schema({ collection: 'captain_earnings', timestamps: true })
export class CaptainEarnings {
  @Prop({ type: String, required: true, unique: true })
  earningUuid!: string;

  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, unique: true })
  bookingUuid!: string;

  @Prop({ type: String, required: true })
  bookingCode!: string;

  @Prop({ type: String, enum: ['CASH', 'UPI', 'ONLINE', 'CARD'], required: true })
  paymentMode!: string;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  grossFareInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  platformFeeInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  subscriptionDeductionInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  taxWithheldInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  netPayableInr!: Types.Decimal128;

  @Prop({ type: Date, required: true, default: Date.now, index: true })
  earnedAt!: Date;
}

export const CaptainEarningsSchema = SchemaFactory.createForClass(CaptainEarnings);
CaptainEarningsSchema.index({ captainUuid: 1, earnedAt: -1 });
