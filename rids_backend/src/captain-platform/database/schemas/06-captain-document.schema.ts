import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainDocumentRecord = HydratedDocument<CaptainDoc>;

export enum CaptainDocType {
  DRIVING_LICENCE = 'DRIVING_LICENCE',
  PAN_CARD = 'PAN_CARD',
  VEHICLE_RC = 'VEHICLE_RC',
  INSURANCE = 'INSURANCE',
  FITNESS_CERTIFICATE = 'FITNESS_CERTIFICATE',
  PERMIT = 'PERMIT',
}

export enum CaptainDocStatus {
  PENDING = 'PENDING',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
}

@Schema({ collection: 'captain_documents', timestamps: true })
export class CaptainDoc {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, index: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, unique: true })
  documentUuid!: string;

  @Prop({ type: String, required: true, enum: Object.values(CaptainDocType) })
  docType!: CaptainDocType;

  @Prop({ type: String, required: true })
  docNumberHash!: string;

  @Prop({ type: String, required: true })
  docNumberEncrypted!: string;

  @Prop({ type: String, required: true })
  docNumberMasked!: string;

  @Prop({ type: String, required: true })
  privateObjectKey!: string;

  @Prop({ type: String, required: true })
  kmsKeyId!: string;

  @Prop({ type: String })
  checksumSha256?: string;

  @Prop({ type: Date })
  expiryDate?: Date;

  @Prop({
    type: String,
    enum: Object.values(CaptainDocStatus),
    default: CaptainDocStatus.PENDING,
    index: true,
  })
  status!: CaptainDocStatus;

  @Prop({ type: String })
  rejectionReason?: string;
}

export const CaptainDocSchema = SchemaFactory.createForClass(CaptainDoc);
CaptainDocSchema.index({ captainUuid: 1, docType: 1 }, { unique: true });
CaptainDocSchema.index({ status: 1, expiryDate: 1 });
