import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CaptainSessionDocument = HydratedDocument<CaptainSession>;

@Schema({ collection: 'captain_sessions', timestamps: true })
export class CaptainSession {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, index: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, required: true, unique: true })
  sessionId!: string;

  @Prop({ type: String, required: true, index: true })
  tokenFamily!: string;

  @Prop({ type: String, required: true, unique: true })
  refreshTokenHash!: string;

  @Prop({ type: String })
  previousRefreshTokenHash?: string;

  @Prop({ type: String })
  deviceId?: string;

  @Prop({ type: String })
  ipHash?: string;

  @Prop({ type: String })
  userAgent?: string;

  @Prop({ type: Boolean, default: false, index: true })
  revoked!: boolean;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}

export const CaptainSessionSchema = SchemaFactory.createForClass(CaptainSession);
CaptainSessionSchema.index({ captainUuid: 1, revoked: 1, expiresAt: -1 });
CaptainSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
