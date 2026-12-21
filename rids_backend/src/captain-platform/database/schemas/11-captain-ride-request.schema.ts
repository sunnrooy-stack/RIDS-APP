import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import type { GeoJsonPoint } from './08-captain-location.schema';

export type CaptainRideRequestDocument = HydratedDocument<CaptainRideRequest>;

@Schema({ collection: 'captain_ride_requests', timestamps: true })
export class CaptainRideRequest {
  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true })
  bookingUuid!: string;

  @Prop({ type: String, required: true })
  bookingCode!: string;

  @Prop({ type: String, required: true })
  customerUuid!: string;

  @Prop({ type: String, trim: true, maxlength: 40 })
  customerFirstName!: string;

  @Prop({ type: Number, min: 1, max: 5 })
  customerRatingSnapshot?: number;

  @Prop({ type: String, required: true, enum: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'] })
  vehicleCategory!: string;

  @Prop({
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  })
  pickupGeo!: GeoJsonPoint;

  @Prop({ type: String, required: true })
  pickupLabel!: string;

  @Prop({
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  })
  dropGeo!: GeoJsonPoint;

  @Prop({ type: String, required: true })
  dropLabel!: string;

  @Prop({ type: Number, required: true, min: 0 })
  estimatedTripKm!: number;

  @Prop({ type: Number, required: true, min: 0 })
  pickupDistanceKm!: number;

  @Prop({ type: Number, required: true, min: 1 })
  estimatedDurationMin!: number;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  estimatedFareInr!: Types.Decimal128;

  @Prop({
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'AUTO_ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED'],
    default: 'PENDING',
    index: true,
  })
  dispatchStatus!: string;

  @Prop({ type: String, default: 'SEARCHING_FOR_DRIVER' })
  authoritativeTripState!: string;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  @Prop({ type: Date })
  respondedAt?: Date;
}

export const CaptainRideRequestSchema =
  SchemaFactory.createForClass(CaptainRideRequest);
CaptainRideRequestSchema.index({ captainUuid: 1, bookingUuid: 1 }, { unique: true });
CaptainRideRequestSchema.index(
  { bookingUuid: 1 },
  {
    name: 'uniq_accepted_booking_assignment',
    unique: true,
    partialFilterExpression: {
      dispatchStatus: { $in: ['ACCEPTED', 'AUTO_ACCEPTED'] },
    },
  },
);
CaptainRideRequestSchema.index({ bookingUuid: 1, dispatchStatus: 1 });
CaptainRideRequestSchema.index({ pickupGeo: '2dsphere' });
CaptainRideRequestSchema.index({ captainUuid: 1, dispatchStatus: 1, createdAt: -1 });
