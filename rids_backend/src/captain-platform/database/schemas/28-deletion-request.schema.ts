import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DeletionRequestDocument = HydratedDocument<DeletionRequestRecord>;

@Schema({ collection: 'deletion_requests', timestamps: true })
export class DeletionRequestRecord {
  @Prop({ type: String, required: true, unique: true })
  deletionUuid!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String, enum: ['REQUESTED', 'HOLD_LEGAL_RETENTION', 'ANONYMIZED', 'COMPLETED'], default: 'REQUESTED', index: true })
  status!: string;

  @Prop({ type: Boolean, default: false })
  financialLedgerRetainedAnonymized!: boolean;

  @Prop({ type: Date })
  executedAt?: Date;
}

export const DeletionRequestSchema = SchemaFactory.createForClass(DeletionRequestRecord);
