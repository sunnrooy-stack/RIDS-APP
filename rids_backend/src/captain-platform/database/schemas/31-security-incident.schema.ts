import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SecurityIncidentDocument = HydratedDocument<SecurityIncident>;

@Schema({ collection: 'security_incidents', timestamps: true })
export class SecurityIncident {
  @Prop({ type: String, required: true, unique: true })
  incidentUuid!: string;

  @Prop({ type: String, index: true })
  subjectUuid?: string;

  @Prop({
    type: String,
    enum: [
      'REPEATED_FAILED_LOGINS',
      'SUSPICIOUS_IP_LOGIN',
      'UNUSUAL_DEVICE_ACCESS',
      'TOKEN_REUSE_REPLAY',
      'UNAUTHORIZED_DOCUMENT_ACCESS',
      'NOSQL_INJECTION_ATTEMPT',
      'PRIVILEGE_ESCALATION_ATTEMPT',
      'UNEXPECTED_DATA_EXPORT',
      'SUSPICIOUS_PAYMENT_MANIPULATION',
      'ABNORMAL_GPS_ACCESS',
    ],
    required: true,
    index: true,
  })
  category!: string;

  @Prop({ type: String, enum: ['MEDIUM', 'HIGH', 'CRITICAL'], required: true })
  severity!: string;

  @Prop({
    type: String,
    enum: ['DETECTED', 'CONTAINED', 'INVESTIGATING', 'RECOVERED', 'CLOSED_FALSE_POSITIVE', 'CLOSED_CONFIRMED'],
    default: 'DETECTED',
    index: true,
  })
  workflowStage!: string;

  @Prop({ type: String, required: true })
  evidenceSummary!: string;

  @Prop({ type: Date, required: true })
  certInReportDueAt!: Date;

  @Prop({ type: Boolean, default: false })
  certInNotified!: boolean;

  @Prop({ type: Boolean, default: false })
  permanentSuspensionExecuted!: boolean;
}

export const SecurityIncidentSchema = SchemaFactory.createForClass(SecurityIncident);
SecurityIncidentSchema.index({ severity: 1, workflowStage: 1, createdAt: -1 });
