import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CaptainAutoAcceptDocument = HydratedDocument<CaptainAutoAccept>;

@Schema({ collection: 'captain_auto_accept', timestamps: true })
export class CaptainAutoAccept {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: Boolean, default: false, index: true })
  enabled!: boolean;

  @Prop({ type: Boolean, default: false })
  explicitConsentGiven!: boolean;

  @Prop({ type: Date })
  consentRecordedAt?: Date;

  @Prop({ type: Number, default: 0, min: 0 })
  minTripKm!: number;

  @Prop({ type: Number, default: 100, min: 1 })
  maxTripKm!: number;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  minFareInr!: Types.Decimal128;

  @Prop({ type: Number, default: 5, min: 0.5, max: 30 })
  maxPickupDistanceKm!: number;

  @Prop({ type: [String], default: [] })
  preferredPickupAreas!: string[];

  @Prop({ type: [String], default: [] })
  preferredDropAreas!: string[];

  @Prop({ type: [String], enum: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'], default: [] })
  eligibleVehicleTypes!: string[];
}

export const CaptainAutoAcceptSchema = SchemaFactory.createForClass(CaptainAutoAccept);
CaptainAutoAcceptSchema.index({ enabled: 1, explicitConsentGiven: 1 });
