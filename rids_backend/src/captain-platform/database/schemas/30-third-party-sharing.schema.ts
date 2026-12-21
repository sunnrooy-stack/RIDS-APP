import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ThirdPartySharingDocument = HydratedDocument<ThirdPartySharingRecord>;

@Schema({ collection: 'third_party_sharing_records', timestamps: true })
export class ThirdPartySharingRecord {
  @Prop({ type: String, required: true, unique: true })
  sharingUuid!: string;

  @Prop({ type: String, required: true })
  processorName!: string;

  @Prop({ type: String, required: true })
  serviceCategory!: string;

  @Prop({ type: [String], required: true })
  sharedFields!: string[];

  @Prop({ type: Boolean, default: true })
  dpaSigned!: boolean;

  @Prop({ type: String, required: true })
  transferSecurity!: string;
}

export const ThirdPartySharingSchema = SchemaFactory.createForClass(ThirdPartySharingRecord);
