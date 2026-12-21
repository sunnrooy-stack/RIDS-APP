import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainAvailabilityDocument = HydratedDocument<CaptainAvailability>;

@Schema({ collection: 'captain_availability', timestamps: true })
export class CaptainAvailability {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: Boolean, default: false, index: true })
  isOnline!: boolean;

  @Prop({ type: Boolean, default: false, index: true })
  isAvailableForDispatch!: boolean;

  @Prop({
    type: String,
    enum: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'],
    required: true,
    index: true,
  })
  activeVehicleCategory!: string;

  @Prop({ type: String, index: true })
  activeTripUuid?: string;

  @Prop({ type: String, required: true, index: true })
  serviceCity!: string;

  @Prop({ type: Date })
  wentOnlineAt?: Date;

  @Prop({ type: Date })
  wentOfflineAt?: Date;
}

export const CaptainAvailabilitySchema =
  SchemaFactory.createForClass(CaptainAvailability);
CaptainAvailabilitySchema.index({
  isOnline: 1,
  isAvailableForDispatch: 1,
  activeVehicleCategory: 1,
  serviceCity: 1,
});
