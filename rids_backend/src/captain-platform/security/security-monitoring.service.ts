import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainSecurityLog,
  CaptainSecurityLogDocument,
  SecurityIncident,
  SecurityIncidentDocument,
} from '../database/schemas';
import { TelemetryService } from '../observability/telemetry.service';
import { KmsEnvelopeService } from './kms-envelope.service';

@Injectable()
export class SecurityMonitoringService {
  private readonly cfg = loadCaptainPlatformConfig();

  constructor(
    @InjectModel(SecurityIncident.name, CAPTAIN_DB_CONNECTION)
    private readonly incidentModel: Model<SecurityIncidentDocument>,
    @InjectModel(CaptainSecurityLog.name, CAPTAIN_DB_CONNECTION)
    private readonly secLogModel: Model<CaptainSecurityLogDocument>,
    private readonly kms: KmsEnvelopeService,
    private readonly telemetry: TelemetryService,
  ) {}

  async raiseIncident(input: {
    subjectUuid?: string;
    category: string;
    severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
    evidenceSummary: string;
    sourceIp?: string;
  }) {
    const incidentUuid = uuidv4();
    const certInReportDueAt = new Date(Date.now() + 6 * 60 * 60 * 1000);
    this.telemetry.securityAlertsTotal.inc({ category: input.category });

    const incident = await this.incidentModel.create({
      incidentUuid,
      subjectUuid: input.subjectUuid,
      category: input.category,
      severity: input.severity,
      workflowStage: 'DETECTED',
      evidenceSummary: this.kms.sanitizeForLogs(input.evidenceSummary),
      certInReportDueAt,
      certInNotified: false,
      permanentSuspensionExecuted: false,
    });

    await this.secLogModel.create({
      eventUuid: uuidv4(),
      captainUuid: input.subjectUuid,
      eventType: this.mapEventType(input.category),
      severity: input.severity,
      sourceIpHash: input.sourceIp ? this.kms.sha256(input.sourceIp) : undefined,
      message: this.kms.sanitizeForLogs(`[${input.category}] ${input.evidenceSummary}`),
      expiresAt: new Date(
        Date.now() +
          Math.max(180, this.cfg.securityLogRetentionDays) * 24 * 60 * 60 * 1000,
      ),
    });

    return incident;
  }

  async advanceIncidentWorkflow(
    incidentUuid: string,
    workflowStage:
      | 'CONTAINED'
      | 'INVESTIGATING'
      | 'RECOVERED'
      | 'CLOSED_FALSE_POSITIVE'
      | 'CLOSED_CONFIRMED',
    certInNotified = false,
  ) {
    const incident = await this.incidentModel.findOneAndUpdate(
      { incidentUuid },
      {
        $set: {
          workflowStage,
          ...(certInNotified ? { certInNotified: true } : {}),
        },
      },
      { new: true },
    );
    if (!incident) throw new NotFoundException('Security incident not found.');
    return incident;
  }

  async listIncidents() {
    return this.incidentModel.find().sort({ createdAt: -1 }).limit(100).lean();
  }

  private mapEventType(category: string): string {
    if (category.includes('TOKEN')) return 'RBAC_DENIED';
    if (category.includes('DOCUMENT')) return 'DOCUMENT_ACCESS_DENIED';
    if (category.includes('LOGIN')) return 'ACCOUNT_LOCKED';
    if (category.includes('EXPORT')) return 'PII_EXPORT_REQUESTED';
    return 'RBAC_DENIED';
  }
}
