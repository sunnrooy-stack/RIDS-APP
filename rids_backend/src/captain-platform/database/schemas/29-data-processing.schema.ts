import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DataProcessingDocument = HydratedDocument<DataProcessingRecord>;

@Schema({ collection: 'data_processing_records', timestamps: true })
export class DataProcessingRecord {
  @Prop({ type: String, required: true, unique: true })
  activityUuid!: string;

  @Prop({ type: String, required: true })
  activityName!: string;

  @Prop({ type: String, required: true })
  purpose!: string;

  @Prop({ type: [String], required: true })
  dataCategories!: string[];

  @Prop({ type: String, required: true })
  dpdpLegalBasis!: string;

  @Prop({ type: String, required: true })
  storageJurisdiction!: string;

  @Prop({ type: Boolean, default: false })
  usedForUnrelatedAdvertising!: boolean;
}

export const DataProcessingSchema = SchemaFactory.createForClass(DataProcessingRecord);
