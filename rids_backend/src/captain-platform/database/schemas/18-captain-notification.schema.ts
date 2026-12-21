import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CaptainNotificationDocument = HydratedDocument<CaptainNotification>;

@Schema({ collection: 'captain_notifications', timestamps: true })
export class CaptainNotification {
  @Prop({ type: String, required: true, unique: true })
  notificationUuid!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: [
      'NEW_RIDE_REQUEST',
      'RIDE_ASSIGNED',
      'CUSTOMER_CANCELLED',
      'PICKUP_REMINDER',
      'EARNINGS_UPDATE',
      'PAYMENT_CONFIRMATION',
      'SUBSCRIPTION_EXPIRY',
      'DOCUMENT_EXPIRY',
      'ADMIN_ANNOUNCEMENT',
    ],
    required: true,
  })
  type!: string;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  body!: string;

  @Prop({ type: Boolean, default: false, index: true })
  isRead!: boolean;

  @Prop({ type: Object })
  metadata?: Record<string, unknown>;
}

export const CaptainNotificationSchema = SchemaFactory.createForClass(CaptainNotification);
CaptainNotificationSchema.index({ captainUuid: 1, isRead: 1, createdAt: -1 });
