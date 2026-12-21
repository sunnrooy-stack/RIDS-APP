import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DataRetentionDocument = HydratedDocument<DataRetentionRecord>;

@Schema({ collection: 'data_retention_records', timestamps: true })
export class DataRetentionRecord {
  @Prop({ type: String, required: true, unique: true })
  policyUuid!: string;

  @Prop({ type: String, required: true, unique: true })
  collectionName!: string;

  @Prop({ type: Number, required: true, min: 1 })
  retentionDays!: number;

  @Prop({ type: String, required: true })
  legalBasis!: string;

  @Prop({ type: String, enum: ['TTL_AUTO_PURGE', 'CRYPTO_SHRED_ANONYMIZE', 'ARCHIVE_ENCRYPTED'], required: true })
  disposalMethod!: string;

  @Prop({ type: Date })
  lastPurgeRunAt?: Date;

  @Prop({ type: Number, default: 0 })
  lastPurgedCount!: number;
}

export const DataRetentionSchema = SchemaFactory.createForClass(DataRetentionRecord);
