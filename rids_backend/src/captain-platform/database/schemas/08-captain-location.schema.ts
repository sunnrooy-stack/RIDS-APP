import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainLocationDocument = HydratedDocument<CaptainLocation>;

export interface GeoJsonPoint {
  type: 'Point';
  coordinates: [number, number];
}

@Schema({ collection: 'captain_locations', timestamps: true })
export class CaptainLocation {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (c: number[]) =>
          Array.isArray(c) && c.length === 2 && c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90,
        message: 'Invalid GeoJSON coordinates [lng, lat].',
      },
    },
  })
  location!: GeoJsonPoint;

  @Prop({ type: Number, min: 0, max: 360, default: 0 })
  heading!: number;

  @Prop({ type: Number, min: 0, default: 0 })
  speedKmh!: number;

  @Prop({ type: String, index: true })
  workingCity?: string;

  @Prop({ type: Boolean, default: false, index: true })
  isSharingEnabled!: boolean;

  @Prop({ type: Date, default: Date.now, index: true })
  recordedAt!: Date;
}

export const CaptainLocationSchema = SchemaFactory.createForClass(CaptainLocation);
CaptainLocationSchema.index({ location: '2dsphere' });
CaptainLocationSchema.index({ isSharingEnabled: 1, workingCity: 1 });
