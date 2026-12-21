import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainProfileDocument = HydratedDocument<CaptainProfile>;

@Schema({ collection: 'captain_profiles', timestamps: true })
export class CaptainProfile {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, trim: true, minlength: 2, maxlength: 120 })
  displayName!: string;

  @Prop({ type: String, required: true })
  fullNameEncrypted!: string;

  @Prop({ type: String })
  addressEncrypted?: string;

  @Prop({ type: String })
  dobEncrypted?: string;

  @Prop({ type: String })
  emergencyContactEncrypted?: string;

  @Prop({ type: String, required: true, index: true })
  workingCity!: string;

  @Prop({
    type: [String],
    enum: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'],
    default: ['BIKE'],
  })
  serviceCategories!: string[];

  @Prop({ type: String, enum: ['en', 'hi'], default: 'en' })
  preferredLanguage!: string;

  @Prop({ type: Number, min: 1, max: 5, default: 5.0 })
  ratingAverage!: number;

  @Prop({ type: Number, min: 0, default: 0 })
  completedRidesCount!: number;
}

export const CaptainProfileSchema = SchemaFactory.createForClass(CaptainProfile);
CaptainProfileSchema.index({ workingCity: 1, serviceCategories: 1 });
