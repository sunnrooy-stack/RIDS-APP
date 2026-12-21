import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { GeoJsonPoint } from './08-captain-location.schema';

export type CaptainLocationHistoryDocument = HydratedDocument<CaptainLocationHistory>;

@Schema({ collection: 'captain_location_history', timestamps: true })
export class CaptainLocationHistory {
  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, index: true })
  activeTripUuid?: string;

  @Prop({
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  })
  location!: GeoJsonPoint;

  @Prop({ type: String, required: true })
  encryptedTelemetry!: string;

  @Prop({ type: Date, required: true, default: Date.now })
  recordedAt!: Date;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}

export const CaptainLocationHistorySchema =
  SchemaFactory.createForClass(CaptainLocationHistory);
CaptainLocationHistorySchema.index({ location: '2dsphere' });
CaptainLocationHistorySchema.index({ captainUuid: 1, recordedAt: -1 });
CaptainLocationHistorySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
