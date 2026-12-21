import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainUserDocument = HydratedDocument<CaptainUser>;

export enum CaptainAccountStatus {
  ACTIVE = 'ACTIVE',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  SUSPENDED = 'SUSPENDED',
  DELETION_REQUESTED = 'DELETION_REQUESTED',
  ANONYMIZED = 'ANONYMIZED',
}

@Schema({ collection: 'captain_users', timestamps: true })
export class CaptainUser {
  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  phoneHash!: string;

  @Prop({ type: String, required: true })
  phoneEncrypted!: string;

  @Prop({ type: String, required: true })
  phoneMasked!: string;

  @Prop({ type: String, index: true, sparse: true })
  emailHash?: string;

  @Prop({ type: String })
  emailEncrypted?: string;

  @Prop({
    type: String,
    enum: Object.values(CaptainAccountStatus),
    default: CaptainAccountStatus.PENDING_VERIFICATION,
    index: true,
  })
  accountStatus!: CaptainAccountStatus;

  @Prop({ type: [String], default: ['CAPTAIN'] })
  roles!: string[];

  @Prop({ type: Number, default: 0, min: 0 })
  failedLoginAttempts!: number;

  @Prop({ type: Date })
  lockedUntil?: Date;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: Date })
  anonymizedAt?: Date;
}

export const CaptainUserSchema = SchemaFactory.createForClass(CaptainUser);
CaptainUserSchema.index({ accountStatus: 1, createdAt: -1 });
