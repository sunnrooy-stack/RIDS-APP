import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainSupportDocument = HydratedDocument<CaptainSupport>;

@Schema({ collection: 'captain_support', timestamps: true })
export class CaptainSupport {
  @Prop({ type: String, required: true, unique: true })
  ticketUuid!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: ['PAYMENT', 'RIDE_ISSUE', 'DOCUMENT_HELP', 'CUSTOMER_DISPUTE', 'SAFETY', 'TECHNICAL'],
    required: true,
  })
  category!: string;

  @Prop({ type: String, required: true, maxlength: 160 })
  subject!: string;

  @Prop({ type: String, required: true, maxlength: 3000 })
  description!: string;

  @Prop({ type: [String], default: [] })
  evidenceObjectKeys!: string[];

  @Prop({ type: String, enum: ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'], default: 'OPEN', index: true })
  status!: string;

  @Prop({ type: String })
  assignedAgentUuid?: string;

  @Prop({ type: String })
  resolutionNotes?: string;
}

export const CaptainSupportSchema = SchemaFactory.createForClass(CaptainSupport);
CaptainSupportSchema.index({ captainUuid: 1, status: 1, createdAt: -1 });
