import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CaptainPayoutDocument = HydratedDocument<CaptainPayout>;

export enum PayoutStatus {
  PENDING = 'PENDING',
  AWAITING_SECOND_APPROVAL = 'AWAITING_SECOND_APPROVAL',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  REVERSED = 'REVERSED',
}

@Schema({ collection: 'captain_payouts', timestamps: true })
export class CaptainPayout {
  @Prop({ type: String, required: true, unique: true })
  payoutUuid!: string;

  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  amountInr!: Types.Decimal128;

  @Prop({ type: String, enum: ['UPI', 'IMPS', 'NEFT'], required: true })
  method!: string;

  @Prop({ type: String, required: true })
  destinationEncrypted!: string;

  @Prop({ type: String, required: true })
  destinationMasked!: string;

  @Prop({ type: String })
  utrReference?: string;

  @Prop({ type: String, enum: Object.values(PayoutStatus), default: PayoutStatus.PENDING, index: true })
  status!: PayoutStatus;

  @Prop({ type: Boolean, default: false })
  dualApprovalRequired!: boolean;

  @Prop({ type: String })
  firstApproverUuid?: string;

  @Prop({ type: String })
  secondApproverUuid?: string;

  @Prop({ type: Date })
  settledAt?: Date;
}

export const CaptainPayoutSchema = SchemaFactory.createForClass(CaptainPayout);
CaptainPayoutSchema.index({ captainUuid: 1, status: 1, createdAt: -1 });
