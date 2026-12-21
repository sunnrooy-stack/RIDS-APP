import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainVehicleDocument = HydratedDocument<CaptainVehicle>;

@Schema({ collection: 'captain_vehicles', timestamps: true })
export class CaptainVehicle {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, index: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, unique: true })
  vehicleUuid!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'],
    index: true,
  })
  category!: string;

  @Prop({ type: String, required: true, trim: true })
  model!: string;

  @Prop({ type: String, trim: true })
  color?: string;

  @Prop({ type: String, required: true, uppercase: true, trim: true, unique: true })
  registrationNumber!: string;

  @Prop({ type: Number, required: true, min: 1, max: 8 })
  passengerCapacity!: number;

  @Prop({ type: Date })
  insuranceExpiry?: Date;

  @Prop({ type: Date })
  fitnessExpiry?: Date;

  @Prop({ type: Boolean, default: false, index: true })
  isVerified!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}

export const CaptainVehicleSchema = SchemaFactory.createForClass(CaptainVehicle);
CaptainVehicleSchema.index({ captainUuid: 1, isActive: 1, isVerified: 1 });
