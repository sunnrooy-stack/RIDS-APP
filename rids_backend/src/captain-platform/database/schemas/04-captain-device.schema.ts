import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainDeviceDocument = HydratedDocument<CaptainDevice>;

@Schema({ collection: 'captain_devices', timestamps: true })
export class CaptainDevice {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true })
  deviceUuid!: string;

  @Prop({ type: String, enum: ['ANDROID', 'IOS'], default: 'ANDROID' })
  platform!: string;

  @Prop({ type: String })
  deviceModel?: string;

  @Prop({ type: String })
  osVersion?: string;

  @Prop({ type: String })
  appVersion?: string;

  @Prop({ type: String })
  fcmTokenEncrypted?: string;

  @Prop({ type: Boolean, default: true })
  isTrusted!: boolean;

  @Prop({ type: Date, default: Date.now })
  lastSeenAt!: Date;
}

export const CaptainDeviceSchema = SchemaFactory.createForClass(CaptainDevice);
CaptainDeviceSchema.index({ captainUuid: 1, deviceUuid: 1 }, { unique: true });
