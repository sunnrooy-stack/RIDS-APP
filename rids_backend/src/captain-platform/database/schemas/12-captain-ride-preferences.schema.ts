import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainRidePreferencesDocument = HydratedDocument<CaptainRidePreferences>;

@Schema({ collection: 'captain_ride_preferences', timestamps: true })
export class CaptainRidePreferences {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: [String], default: [] })
  preferredPickupZones!: string[];

  @Prop({ type: [String], default: [] })
  preferredDropZones!: string[];

  @Prop({ type: Boolean, default: true })
  acceptCashRides!: boolean;

  @Prop({ type: Boolean, default: true })
  acceptDigitalRides!: boolean;

  @Prop({ type: Boolean, default: true })
  soundAlertsEnabled!: boolean;
}

export const CaptainRidePreferencesSchema =
  SchemaFactory.createForClass(CaptainRidePreferences);
