import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DataAccessLogDocument = HydratedDocument<DataAccessLog>;

@Schema({ collection: 'data_access_logs', timestamps: { createdAt: true, updatedAt: false } })
export class DataAccessLog {
  @Prop({ type: String, required: true, unique: true })
  accessUuid!: string;

  @Prop({ type: String, required: true, index: true })
  actorUuid!: string;

  @Prop({ type: String, required: true })
  actorRole!: string;

  @Prop({ type: String, required: true, index: true })
  subjectCaptainUuid!: string;

  @Prop({ type: String, required: true })
  resourceType!: string;

  @Prop({ type: String, required: true })
  purpose!: string;

  @Prop({ type: String, enum: ['ALLOWED', 'DENIED'], required: true })
  outcome!: string;

  @Prop({ type: String })
  requestId?: string;
}

export const DataAccessLogSchema = SchemaFactory.createForClass(DataAccessLog);
DataAccessLogSchema.index({ subjectCaptainUuid: 1, createdAt: -1 });
