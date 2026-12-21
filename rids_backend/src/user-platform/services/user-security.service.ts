import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'node:crypto';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { DistributedCircuitBreaker } from '../../captain-platform/resilience/circuit-breaker';
import { TelemetryService } from '../../captain-platform/observability/telemetry.service';
import { RIDS_SECURITY_DB_CONNECTION } from '../database/dual-mongo.module';
import {
  SecurityIncidentRecord,
  SecurityIncidentRecordDocument,
  SuspiciousUserActivity,
  SuspiciousUserActivityDocument,
  UserAccessLog,
  UserAccessLogDocument,
  UserAuditLog,
  UserAuditLogDocument,
  UserBlockRecord,
  UserBlockRecordDocument,
  UserDeviceRisk,
  UserDeviceRiskDocument,
  UserIpHistory,
  UserIpHistoryDocument,
  UserLoginAttempt,
  UserLoginAttemptDocument,
  UserRateLimitEvent,
  UserRateLimitEventDocument,
  UserSecurityEvent,
  UserSecurityEventDocument,
} from '../database/schemas/security-db.schemas';

@Injectable()
export class UserSecurityService {
  private readonly securityDbBreaker: DistributedCircuitBreaker;

  constructor(
    private readonly telemetry: TelemetryService,
    @InjectModel(UserSecurityEvent.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly eventModel: Model<UserSecurityEventDocument>,
    @InjectModel(UserLoginAttempt.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly loginAttemptModel: Model<UserLoginAttemptDocument>,
    @InjectModel(UserBlockRecord.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly blockModel: Model<UserBlockRecordDocument>,
    @InjectModel(UserDeviceRisk.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly deviceRiskModel: Model<UserDeviceRiskDocument>,
    @InjectModel(UserIpHistory.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly ipHistoryModel: Model<UserIpHistoryDocument>,
    @InjectModel(UserAccessLog.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly accessLogModel: Model<UserAccessLogDocument>,
    @InjectModel(UserAuditLog.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly auditLogModel: Model<UserAuditLogDocument>,
    @InjectModel(SuspiciousUserActivity.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly suspiciousModel: Model<SuspiciousUserActivityDocument>,
    @InjectModel(UserRateLimitEvent.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly rateEventModel: Model<UserRateLimitEventDocument>,
    @InjectModel(SecurityIncidentRecord.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly incidentModel: Model<SecurityIncidentRecordDocument>,
  ) {
    this.securityDbBreaker = new DistributedCircuitBreaker('rids-security-db', {
      failureThreshold: 8,
      resetTimeoutMs: 10_000,
      maxConcurrent: 500,
    });
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T | null> {
    return this.securityDbBreaker
      .execute(async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            return await fn();
          } catch (err) {
            if (attempt === 1) throw err;
            await new Promise((r) =>
              setTimeout(r, 15 + Math.floor(Math.random() * 25)),
            );
          }
        }
        return null;
      })
      .catch(() => null);
  }

  maskIp(ip: string): string {
    if (!ip) return 'unknown';
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.*.*`;
    }
    return `${ip.slice(0, 8)}:***`;
  }

  async isBlocked(checks: {
    userId?: string;
    ipHash?: string;
    deviceId?: string;
  }): Promise<UserBlockRecord | null> {
    const now = new Date();
    const conditions: Array<Record<string, unknown>> = [];
    if (checks.userId) {
      conditions.push({ subjectType: 'USER', subjectKey: checks.userId });
    }
    if (checks.ipHash) {
      conditions.push({ subjectType: 'IP', subjectKey: checks.ipHash });
    }
    if (checks.deviceId) {
      conditions.push({ subjectType: 'DEVICE', subjectKey: checks.deviceId });
    }
    if (conditions.length === 0) return null;

    return this.blockModel
      .findOne({
        active: true,
        $or: conditions,
        $and: [
          {
            $or: [
              { blockedUntil: { $exists: false } },
              { blockedUntil: null },
              { blockedUntil: { $gt: now } },
            ],
          },
        ],
      })
      .lean();
  }

  async recordLoginAttempt(params: {
    identifierHash: string;
    userId?: string;
    ipHash: string;
    deviceId: string;
    success: boolean;
    failureReason?: string;
    riskScore?: number;
  }): Promise<void> {
    await this.withRetry(() =>
      this.loginAttemptModel.create({
        attemptId: uuidv4(),
        ...params,
      }),
    );
  }

  async countRecentFailedLogins(
    identifierHash: string,
    sinceMinutes = 15,
  ): Promise<number> {
    const since = new Date(Date.now() - sinceMinutes * 60_000);
    return this.loginAttemptModel.countDocuments({
      identifierHash,
      success: false,
      createdAt: { $gte: since },
    });
  }

  async recordSecurityEvent(params: {
    userId?: string;
    eventType: string;
    severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    ipHash?: string;
    deviceId?: string;
    endpoint?: string;
    details?: Record<string, unknown>;
  }): Promise<void> {
    if (params.severity === 'HIGH' || params.severity === 'CRITICAL') {
      this.telemetry.securityAlertsTotal.inc({ category: params.eventType });
    }
    await this.withRetry(() =>
      this.eventModel.create({
        eventId: uuidv4(),
        severity: params.severity ?? 'LOW',
        details: params.details ?? {},
        ...params,
      }),
    );
  }

  async upsertIpHistory(
    userId: string,
    ipHash: string,
    rawIp: string,
  ): Promise<{ isNewIp: boolean }> {
    const existing = await this.ipHistoryModel
      .findOne({ userId, ipHash })
      .lean();
    await this.withRetry(() =>
      this.ipHistoryModel.findOneAndUpdate(
        { userId, ipHash },
        {
          $set: {
            maskedIp: this.maskIp(rawIp),
            lastSeenAt: new Date(),
          },
          $setOnInsert: { firstSeenAt: new Date() },
          $inc: { seenCount: 1 },
        },
        { upsert: true },
      ),
    );
    return { isNewIp: !existing };
  }

  async evaluateDeviceRisk(params: {
    deviceId: string;
    userId?: string;
    addScore?: number;
    reason?: string;
  }): Promise<number> {
    const doc = await this.withRetry(() =>
      this.deviceRiskModel.findOneAndUpdate(
        { deviceId: params.deviceId },
        {
          $set: { userId: params.userId, lastEvaluatedAt: new Date() },
          ...(params.addScore ? { $inc: { riskScore: params.addScore } } : {}),
          ...(params.reason
            ? { $addToSet: { flaggedReasons: params.reason } }
            : {}),
        },
        { upsert: true, new: true },
      ),
    );
    return doc?.riskScore ?? 0;
  }

  async recordSuspicious(params: {
    userId?: string;
    pattern: string;
    riskScore: number;
    details?: Record<string, unknown>;
  }): Promise<void> {
    this.telemetry.securityAlertsTotal.inc({ category: params.pattern });
    await this.withRetry(() =>
      this.suspiciousModel.create({
        alertId: uuidv4(),
        userId: params.userId,
        pattern: params.pattern,
        riskScore: Math.min(100, params.riskScore),
        details: params.details ?? {},
      }),
    );
  }

  async recordAccessLog(params: {
    userId?: string;
    method: string;
    path: string;
    statusCode: number;
    latencyMs: number;
    ipHash: string;
    deviceId?: string;
  }): Promise<void> {
    await this.withRetry(() =>
      this.accessLogModel.create({
        logId: uuidv4(),
        ...params,
      }),
    );
  }

  async recordAuditLog(params: {
    actorId: string;
    actorType: string;
    action: string;
    targetUserId: string;
    reason: string;
    beforeState?: unknown;
    afterState?: unknown;
  }): Promise<void> {
    const hashState = (v: unknown) =>
      v === undefined
        ? undefined
        : crypto
            .createHash('sha256')
            .update(JSON.stringify(v))
            .digest('hex');

    await this.auditLogModel.create({
      auditId: uuidv4(),
      actorId: params.actorId,
      actorType: params.actorType,
      action: params.action,
      targetUserId: params.targetUserId,
      reason: params.reason,
      beforeHash: hashState(params.beforeState),
      afterHash: hashState(params.afterState),
    });
  }

  async blockUser(params: {
    userId: string;
    reason: string;
    actorId: string;
    riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    durationMinutes?: number;
  }): Promise<void> {
    await this.blockModel.create({
      blockId: uuidv4(),
      subjectType: 'USER',
      subjectKey: params.userId,
      userId: params.userId,
      reason: params.reason,
      riskLevel: params.riskLevel ?? 'HIGH',
      active: true,
      blockedUntil: params.durationMinutes
        ? new Date(Date.now() + params.durationMinutes * 60_000)
        : undefined,
      createdBy: params.actorId,
    });
  }

  async liftUserBlocks(userId: string, actorId: string): Promise<void> {
    await this.blockModel.updateMany(
      { subjectType: 'USER', subjectKey: userId, active: true },
      { $set: { active: false, liftedAt: new Date(), liftedBy: actorId } },
    );
  }

  async getSecurityEvents(limit = 50) {
    const [events, suspicious, rateLimits, incidents] = await Promise.all([
      this.eventModel.find().sort({ createdAt: -1 }).limit(limit).lean(),
      this.suspiciousModel.find().sort({ createdAt: -1 }).limit(limit).lean(),
      this.rateEventModel.find().sort({ createdAt: -1 }).limit(limit).lean(),
      this.incidentModel.find().sort({ detectedAt: -1 }).limit(20).lean(),
    ]);
    return { events, suspicious, rateLimits, incidents };
  }

  async getBlockedUsers(limit = 50) {
    return this.blockModel
      .find({ active: true })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async getSecurityCounters() {
    const since1h = new Date(Date.now() - 3_600_000);
    const [
      suspiciousCount,
      blockedAccountsCount,
      failedRequests1h,
      rateLimitBlocks1h,
    ] = await Promise.all([
      this.suspiciousModel.countDocuments({ reviewed: false }),
      this.blockModel.countDocuments({ active: true, subjectType: 'USER' }),
      this.accessLogModel.countDocuments({
        createdAt: { $gte: since1h },
        statusCode: { $gte: 400 },
      }),
      this.rateEventModel.countDocuments({
        createdAt: { $gte: since1h },
        blocked: true,
      }),
    ]);

    return {
      suspiciousCount,
      blockedAccountsCount,
      failedRequests1h,
      rateLimitBlocks1h,
    };
  }
}
