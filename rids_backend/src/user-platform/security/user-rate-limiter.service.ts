import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RedisClusterService } from '../../captain-platform/cache/redis-cluster.service';
import { KafkaEventBusService } from '../../captain-platform/streaming/kafka-event-bus.service';
import { KmsEnvelopeService } from '../../captain-platform/security/kms-envelope.service';
import { loadUserPlatformConfig } from '../config/user-platform.config';
import { RIDS_SECURITY_DB_CONNECTION } from '../database/dual-mongo.module';
import {
  SuspiciousUserActivity,
  SuspiciousUserActivityDocument,
  UserBlockRecord,
  UserBlockRecordDocument,
  UserDeviceRisk,
  UserDeviceRiskDocument,
  UserRateLimitEvent,
  UserRateLimitEventDocument,
} from '../database/schemas/security-db.schemas';

export type RatePolicyName =
  | 'normal_api'
  | 'profile_update'
  | 'auth'
  | 'ride_ops'
  | 'financial_sensitive'
  | 'data_export';

export interface RatePolicyRule {
  name: RatePolicyName;
  windowMs: number;
  windowLimit: number;
  bucketCapacity: number;
  refillPerSec: number;
  essential: boolean;
}

export interface RateCheckInput {
  policy: RatePolicyName;
  endpoint: string;
  userId?: string;
  ip: string;
  deviceId?: string;
  userAgent?: string;
}

@Injectable()
export class UserRateLimiterService {
  private inFlight = 0;
  private readonly cfg = loadUserPlatformConfig();

  constructor(
    private readonly redis: RedisClusterService,
    private readonly kms: KmsEnvelopeService,
    private readonly kafka: KafkaEventBusService,
    @InjectModel(UserRateLimitEvent.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly rateEventModel: Model<UserRateLimitEventDocument>,
    @InjectModel(UserBlockRecord.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly blockModel: Model<UserBlockRecordDocument>,
    @InjectModel(SuspiciousUserActivity.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly suspiciousModel: Model<SuspiciousUserActivityDocument>,
    @InjectModel(UserDeviceRisk.name, RIDS_SECURITY_DB_CONNECTION)
    private readonly deviceRiskModel: Model<UserDeviceRiskDocument>,
  ) {}

  getPolicy(name: RatePolicyName): RatePolicyRule {
    const num = (envKey: string, fallback: number) =>
      Number(process.env[envKey] ?? fallback);

    const rules: Record<RatePolicyName, RatePolicyRule> = {
      normal_api: {
        name: 'normal_api',
        windowMs: 60_000,
        windowLimit: num('USER_RL_NORMAL_MIN', 120),
        bucketCapacity: num('USER_RL_NORMAL_BURST', 40),
        refillPerSec: 2,
        essential: false,
      },
      profile_update: {
        name: 'profile_update',
        windowMs: 60_000,
        windowLimit: num('USER_RL_PROFILE_MIN', 20),
        bucketCapacity: num('USER_RL_PROFILE_BURST', 8),
        refillPerSec: 0.5,
        essential: false,
      },
      auth: {
        name: 'auth',
        windowMs: 60_000,
        windowLimit: num('USER_RL_AUTH_MIN', 15),
        bucketCapacity: num('USER_RL_AUTH_BURST', 6),
        refillPerSec: 0.25,
        essential: true,
      },
      ride_ops: {
        name: 'ride_ops',
        windowMs: 60_000,
        windowLimit: num('USER_RL_RIDE_MIN', 240),
        bucketCapacity: num('USER_RL_RIDE_BURST', 60),
        refillPerSec: 4,
        essential: true,
      },
      financial_sensitive: {
        name: 'financial_sensitive',
        windowMs: 60_000,
        windowLimit: num('USER_RL_FINANCE_MIN', 15),
        bucketCapacity: num('USER_RL_FINANCE_BURST', 5),
        refillPerSec: 0.25,
        essential: false,
      },
      data_export: {
        name: 'data_export',
        windowMs: 60_000,
        windowLimit: num('USER_RL_EXPORT_MIN', 5),
        bucketCapacity: num('USER_RL_EXPORT_BURST', 3),
        refillPerSec: 0.1,
        essential: false,
      },
    };
    return rules[name];
  }

  enterRequest(policyName: RatePolicyName): void {
    const policy = this.getPolicy(policyName);
    const maxTotal = this.cfg.maxInFlightRequests;
    const shedThreshold = Math.floor(maxTotal * 0.8);

    if (!policy.essential && this.inFlight >= shedThreshold) {
      throw new ServiceUnavailableException(
        'Server under high load; reserving capacity for essential auth and ride operations.',
      );
    }
    if (this.inFlight >= maxTotal) {
      throw new ServiceUnavailableException(
        'Server concurrency capacity reached; please retry shortly.',
      );
    }
    this.inFlight++;
  }

  exitRequest(): void {
    if (this.inFlight > 0) this.inFlight--;
  }

  getInFlightCount(): number {
    return this.inFlight;
  }

  hashAnonFingerprint(ip: string, userAgent = ''): string {
    return crypto
      .createHash('sha256')
      .update(`${ip}|${userAgent}`)
      .digest('hex')
      .slice(0, 24);
  }

  async enforceAllDimensions(
    input: RateCheckInput,
  ): Promise<{ remaining: number; policy: RatePolicyName }> {
    const rule = this.getPolicy(input.policy);
    const ipHash = this.kms.blindIndex(input.ip || 'unknown');
    const anonFp = this.hashAnonFingerprint(
      input.ip || 'unknown',
      input.userAgent,
    );

    const dimensions: Array<{ dim: string; subjectKey: string; mult: number }> = [
      { dim: 'ip', subjectKey: `ip:${ipHash}`, mult: input.userId ? 3 : 1 },
      { dim: 'endpoint', subjectKey: `ep:${input.policy}:${ipHash}`, mult: 1 },
    ];

    if (input.userId) {
      dimensions.push({
        dim: 'user',
        subjectKey: `uid:${input.userId}`,
        mult: 1,
      });
    } else {
      dimensions.push({
        dim: 'anon',
        subjectKey: `anon:${anonFp}`,
        mult: 1,
      });
    }

    if (input.deviceId) {
      dimensions.push({
        dim: 'device',
        subjectKey: `dev:${input.deviceId}`,
        mult: 1,
      });
    }

    let minRemaining = Number.MAX_SAFE_INTEGER;
    const memberBase = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    for (const d of dimensions) {
      const bucketKey = `rl:tb:${rule.name}:${d.subjectKey}`;
      const windowKey = `rl:sw:${rule.name}:${d.subjectKey}`;

      const bucketRes = await this.redis.consumeTokenBucket(
        bucketKey,
        Math.max(1, rule.bucketCapacity * d.mult),
        rule.refillPerSec * d.mult,
      );
      const winRes = await this.redis.consumeSlidingWindow(
        windowKey,
        rule.windowMs,
        Math.max(1, rule.windowLimit * d.mult),
        `${memberBase}:${d.dim}`,
      );

      minRemaining = Math.min(
        minRemaining,
        bucketRes.remaining,
        winRes.remaining,
      );

      if (!bucketRes.allowed || !winRes.allowed) {
        const algorithm = !bucketRes.allowed ? 'TOKEN_BUCKET' : 'SLIDING_WINDOW';
        await this.handleRateLimitViolation({
          subjectKey: d.subjectKey,
          userId: input.userId,
          ipHash,
          deviceId: input.deviceId,
          policy: rule.name,
          algorithm,
          endpoint: input.endpoint,
        });
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Rate limit exceeded (${rule.name} / ${d.dim}). Please slow down.`,
            retryAfterMs: Math.max(bucketRes.retryAfterMs, 1000),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    return {
      remaining: minRemaining === Number.MAX_SAFE_INTEGER ? rule.windowLimit : minRemaining,
      policy: rule.name,
    };
  }

  private async handleRateLimitViolation(params: {
    subjectKey: string;
    userId?: string;
    ipHash: string;
    deviceId?: string;
    policy: string;
    algorithm: string;
    endpoint: string;
  }): Promise<void> {
    await this.rateEventModel
      .create({
        eventId: uuidv4(),
        subjectKey: params.subjectKey,
        userId: params.userId,
        ipHash: params.ipHash,
        deviceId: params.deviceId,
        policy: params.policy,
        algorithm: params.algorithm,
        endpoint: params.endpoint,
        blocked: true,
      })
      .catch(() => {});

    // Only flag/restrict on sustained abusive traffic (>= 10 blocks in 5 min), never on 3 normal requests
    const strikeKey = `rl:strikes:${params.subjectKey}`;
    const currentStrikes = Number((await this.redis.get(strikeKey)) ?? '0') + 1;
    await this.redis.set(strikeKey, String(currentStrikes), 300);

    const abuseThreshold = Number(process.env.USER_ABUSE_STRIKE_THRESHOLD ?? 10);
    if (currentStrikes >= abuseThreshold) {
      await this.suspiciousModel
        .create({
          alertId: uuidv4(),
          userId: params.userId,
          pattern: 'SUSTAINED_RATE_LIMIT_ABUSE',
          riskScore: 80,
          details: {
            subjectKey: params.subjectKey,
            policy: params.policy,
            strikesIn5Min: currentStrikes,
          },
        })
        .catch(() => {});

      if (params.deviceId) {
        await this.deviceRiskModel
          .findOneAndUpdate(
            { deviceId: params.deviceId },
            {
              $set: {
                userId: params.userId,
                lastEvaluatedAt: new Date(),
                blocked: currentStrikes >= abuseThreshold + 5,
              },
              $inc: { riskScore: 20 },
              $addToSet: { flaggedReasons: 'RATE_LIMIT_ABUSE' },
            },
            { upsert: true },
          )
          .catch(() => {});
      }

      const subjectType = params.userId
        ? 'USER'
        : params.deviceId
          ? 'DEVICE'
          : 'IP';
      const blockSubjectKey = params.userId ?? params.deviceId ?? params.ipHash;
      await this.blockModel
        .create({
          blockId: uuidv4(),
          subjectType,
          subjectKey: blockSubjectKey,
          userId: params.userId,
          reason: `Temporary restriction after ${currentStrikes} rate-limit violations`,
          riskLevel: 'HIGH',
          active: true,
          blockedUntil: new Date(Date.now() + 15 * 60_000),
          createdBy: 'AUTO_ABUSE_PROTECTION',
        })
        .catch(() => {});

      await this.kafka
        .publish('captain.security.alert', params.userId ?? params.ipHash, {
          category: 'SUSTAINED_RATE_LIMIT_ABUSE',
          subjectKey: params.subjectKey,
          strikes: currentStrikes,
        })
        .catch(() => {});
    }
  }
}
