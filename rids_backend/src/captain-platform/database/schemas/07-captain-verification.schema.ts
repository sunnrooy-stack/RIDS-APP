import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainVerificationDocument = HydratedDocument<CaptainVerification>;

export enum VerificationState {
  PENDING = 'PENDING',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
}

@Schema({ collection: 'captain_verifications', timestamps: true })
export class CaptainVerification {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: Object.values(VerificationState),
    default: VerificationState.PENDING,
    index: true,
  })
  overallStatus!: VerificationState;

  @Prop({ type: Boolean, default: false })
  eligibleToDrive!: boolean;

  @Prop({ type: String })
  reviewerUuid?: string;

  @Prop({ type: String })
  decisionNotes?: string;

  @Prop({ type: Date })
  reviewedAt?: Date;
}

export const CaptainVerificationSchema =
  SchemaFactory.createForClass(CaptainVerification);
CaptainVerificationSchema.index({ overallStatus: 1, eligibleToDrive: 1 });
