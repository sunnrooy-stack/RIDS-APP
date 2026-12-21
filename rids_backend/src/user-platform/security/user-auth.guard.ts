import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RedisClusterService } from '../../captain-platform/cache/redis-cluster.service';
import { KmsEnvelopeService } from '../../captain-platform/security/kms-envelope.service';
import { loadUserPlatformConfig } from '../config/user-platform.config';
import { RIDS_USER_DB_CONNECTION } from '../database/dual-mongo.module';
import {
  UserAccountStatus,
  UserRecord,
  UserRecordDocument,
  UserSessionRecord,
  UserSessionRecordDocument,
} from '../database/schemas/user-db.schemas';
import { UserSecurityService } from '../services/user-security.service';
import {
  RatePolicyName,
  UserRateLimiterService,
} from './user-rate-limiter.service';

export const USER_RATE_POLICY_KEY = 'user_rate_policy';
export const UserRatePolicy = (policy: RatePolicyName) =>
  SetMetadata(USER_RATE_POLICY_KEY, policy);

export interface AuthenticatedPlatformUser {
  userId: string;
  sessionId: string;
  deviceId: string;
  roles: string[];
  ipHash: string;
}

@Injectable()
export class UserJwtGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly redis: RedisClusterService,
    private readonly kms: KmsEnvelopeService,
    @InjectModel(UserRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly userModel: Model<UserRecordDocument>,
    @InjectModel(UserSessionRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly sessionModel: Model<UserSessionRecordDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing user bearer token.');
    }

    const token = authHeader.slice(7).trim();
    const cfg = loadUserPlatformConfig();

    let payload: {
      sub: string;
      sid: string;
      did: string;
      tv: number;
      roles: string[];
      scope?: string;
    };
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: cfg.accessJwtSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired user access token.');
    }

    if (payload.scope !== 'USER_PLATFORM') {
      throw new UnauthorizedException('Token scope mismatch.');
    }

    // Fast path via Redis session cache (falls back to MongoDB when cold)
    const cachedRevoked = await this.redis.get(`usess:revoked:${payload.sid}`);
    if (cachedRevoked === '1') {
      throw new UnauthorizedException('Session has been revoked.');
    }

    const cachedVersion = await this.redis.get(`user:tv:${payload.sub}`);
    if (cachedVersion !== null && Number(cachedVersion) !== payload.tv) {
      throw new UnauthorizedException(
        'Session invalidated after global logout or security reset.',
      );
    }

    if (cachedVersion === null) {
      const [user, session] = await Promise.all([
        this.userModel
          .findOne({ userId: payload.sub })
          .select('status tokenVersion roles')
          .lean(),
        this.sessionModel
          .findOne({ sessionId: payload.sid, userId: payload.sub })
          .select('revoked expiresAt')
          .lean(),
      ]);

      if (!user || user.status !== UserAccountStatus.ACTIVE) {
        throw new ForbiddenException(
          `Account is not active (${user?.status ?? 'MISSING'}).`,
        );
      }
      if (user.tokenVersion !== payload.tv) {
        throw new UnauthorizedException('Token version invalidated.');
      }
      if (!session || session.revoked || session.expiresAt < new Date()) {
        await this.redis.set(`usess:revoked:${payload.sid}`, '1', 900);
        throw new UnauthorizedException('Session expired or revoked.');
      }
      await this.redis.set(
        `user:tv:${payload.sub}`,
        String(user.tokenVersion),
        120,
      );
    } else {
      const userStatus = await this.redis.get(`user:status:${payload.sub}`);
      if (userStatus && userStatus !== UserAccountStatus.ACTIVE) {
        throw new ForbiddenException(`Account is ${userStatus}.`);
      }
    }

    req.authUser = {
      userId: payload.sub,
      sessionId: payload.sid,
      deviceId: payload.did,
      roles: payload.roles ?? ['CAPTAIN_USER'],
      ipHash: this.kms.blindIndex(req.ip || 'unknown'),
    } satisfies AuthenticatedPlatformUser;

    return true;
  }
}

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimiter: UserRateLimiterService,
    private readonly securityService: UserSecurityService,
    private readonly kms: KmsEnvelopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const policy =
      this.reflector.getAllAndOverride<RatePolicyName>(USER_RATE_POLICY_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'normal_api';

    const ip = String(req.ip || 'unknown');
    const ipHash = this.kms.blindIndex(ip);
    const deviceId =
      (req.headers['x-device-id'] as string | undefined) ||
      (req.body?.deviceId as string | undefined) ||
      req.authUser?.deviceId;
    const userId = req.authUser?.userId as string | undefined;

    this.rateLimiter.enterRequest(policy);
    try {
      const blocked = await this.securityService.isBlocked({
        userId,
        ipHash,
        deviceId,
      });
      if (blocked) {
        throw new ForbiddenException(
          `ACCESS BLOCKED (${blocked.subjectType}): ${blocked.reason}`,
        );
      }

      const result = await this.rateLimiter.enforceAllDimensions({
        policy,
        endpoint: req.originalUrl || req.url || 'unknown',
        userId,
        ip,
        deviceId,
        userAgent: String(req.headers['user-agent'] ?? ''),
      });
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('X-RateLimit-Policy', result.policy);
      return true;
    } finally {
      this.rateLimiter.exitRequest();
    }
  }
}
