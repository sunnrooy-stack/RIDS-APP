import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'node:crypto';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { RedisClusterService } from '../../captain-platform/cache/redis-cluster.service';
import { TelemetryService } from '../../captain-platform/observability/telemetry.service';
import { DistributedCircuitBreaker } from '../../captain-platform/resilience/circuit-breaker';
import { KmsEnvelopeService } from '../../captain-platform/security/kms-envelope.service';
import { KafkaEventBusService } from '../../captain-platform/streaming/kafka-event-bus.service';
import { loadUserPlatformConfig } from '../config/user-platform.config';
import { RIDS_USER_DB_CONNECTION } from '../database/dual-mongo.module';
import {
  UserAccountStatus,
  UserActivityRecord,
  UserActivityRecordDocument,
  UserAddressRecord,
  UserAddressRecordDocument,
  UserDeviceRecord,
  UserDeviceRecordDocument,
  UserPermissionRecord,
  UserPermissionRecordDocument,
  UserPreferenceRecord,
  UserPreferenceRecordDocument,
  UserProfileRecord,
  UserProfileRecordDocument,
  UserRecord,
  UserRecordDocument,
  UserRoleRecord,
  UserRoleRecordDocument,
  UserSessionRecord,
  UserSessionRecordDocument,
  UserSettingRecord,
  UserSettingRecordDocument,
  UserStatusHistoryRecord,
  UserStatusHistoryRecordDocument,
} from '../database/schemas/user-db.schemas';
import {
  AccountDeletionDto,
  LoginPlatformUserDto,
  RecoverAccountDto,
  RegisterDeviceDto,
  RegisterPlatformUserDto,
  UpdatePlatformUserProfileDto,
} from '../dto/user-platform.dto';
import { UserSecurityService } from './user-security.service';

export interface RequestMeta {
  ip: string;
  userAgent?: string;
}

@Injectable()
export class UserManagementService {
  private readonly cfg = loadUserPlatformConfig();
  private readonly userDbBreaker: DistributedCircuitBreaker;

  constructor(
    private readonly jwtService: JwtService,
    private readonly redis: RedisClusterService,
    private readonly kms: KmsEnvelopeService,
    private readonly kafka: KafkaEventBusService,
    private readonly telemetry: TelemetryService,
    private readonly securityService: UserSecurityService,
    @InjectModel(UserRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly userModel: Model<UserRecordDocument>,
    @InjectModel(UserProfileRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly profileModel: Model<UserProfileRecordDocument>,
    @InjectModel(UserDeviceRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly deviceModel: Model<UserDeviceRecordDocument>,
    @InjectModel(UserSessionRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly sessionModel: Model<UserSessionRecordDocument>,
    @InjectModel(UserPreferenceRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly prefModel: Model<UserPreferenceRecordDocument>,
    @InjectModel(UserAddressRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly addressModel: Model<UserAddressRecordDocument>,
    @InjectModel(UserActivityRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly activityModel: Model<UserActivityRecordDocument>,
    @InjectModel(UserRoleRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly roleModel: Model<UserRoleRecordDocument>,
    @InjectModel(UserPermissionRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly permModel: Model<UserPermissionRecordDocument>,
    @InjectModel(UserSettingRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly settingModel: Model<UserSettingRecordDocument>,
    @InjectModel(UserStatusHistoryRecord.name, RIDS_USER_DB_CONNECTION)
    private readonly statusHistoryModel: Model<UserStatusHistoryRecordDocument>,
  ) {
    this.userDbBreaker = new DistributedCircuitBreaker('rids-user-db', {
      failureThreshold: 6,
      resetTimeoutMs: 10_000,
      maxConcurrent: 1000,
    });
  }

  private normalizePhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      return `+91${digits}`;
    }
    if (digits.length === 12 && digits.startsWith('91')) {
      return `+${digits}`;
    }
    throw new BadRequestException('Invalid Indian mobile number.');
  }

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, storedHash?: string): boolean {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, hex] = storedHash.split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(hex, 'hex');
    if (candidate.length !== original.length) return false;
    return crypto.timingSafeEqual(candidate, original);
  }

  private maskPhone(phone: string): string {
    return `${phone.slice(0, 5)}****${phone.slice(-2)}`;
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!domain) return '***';
    return `${local.slice(0, 2)}***@${domain}`;
  }

  private async ensureDefaultRbac(): Promise<void> {
    await this.roleModel
      .updateOne(
        { roleName: 'CAPTAIN_USER' },
        {
          $setOnInsert: {
            roleName: 'CAPTAIN_USER',
            description: 'Standard RIDS Captain User account',
            permissions: [
              'profile:read',
              'profile:write',
              'sessions:manage',
              'rides:accept',
            ],
            isSystem: true,
          },
        },
        { upsert: true },
      )
      .catch(() => {});

    await this.permModel
      .updateOne(
        { permissionKey: 'profile:read' },
        {
          $setOnInsert: {
            permissionKey: 'profile:read',
            resource: 'user_profile',
            action: 'read',
            description: 'Read own profile and preferences',
          },
        },
        { upsert: true },
      )
      .catch(() => {});
  }

  private async recordActivity(params: {
    userId: string;
    sessionId?: string;
    action: string;
    resource: string;
    ipHash?: string;
    deviceId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.activityModel
      .create({
        activityId: uuidv4(),
        userId: params.userId,
        sessionId: params.sessionId,
        action: params.action,
        resource: params.resource,
        ipHash: params.ipHash,
        deviceId: params.deviceId,
        metadata: params.metadata ?? {},
      })
      .catch(() => {});
  }

  private async issueTokensAndSession(params: {
    user: UserRecordDocument;
    deviceId: string;
    ipHash: string;
    userAgent?: string;
  }) {
    const sessionId = uuidv4();
    const refreshToken = crypto.randomBytes(48).toString('hex');
    const refreshTokenHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const setting = await this.settingModel
      .findOne({ userId: params.user.userId })
      .lean();
    const maxSessions =
      setting?.concurrentSessionLimit ?? this.cfg.maxConcurrentSessions;

    const activeSessions = await this.sessionModel
      .find({ userId: params.user.userId, revoked: false })
      .sort({ createdAt: 1 });

    if (activeSessions.length >= maxSessions) {
      const toEvict = activeSessions.slice(
        0,
        activeSessions.length - maxSessions + 1,
      );
      for (const old of toEvict) {
        old.revoked = true;
        old.revokedReason = 'CONCURRENT_SESSION_LIMIT_EXCEEDED';
        await old.save();
        await this.redis.set(`usess:revoked:${old.sessionId}`, '1', 900);
      }
    }

    const expiresAt = new Date(
      Date.now() + this.cfg.refreshTokenTtlDays * 86_400_000,
    );

    await this.sessionModel.create({
      sessionId,
      userId: params.user.userId,
      deviceId: params.deviceId,
      refreshTokenHash,
      ipHash: params.ipHash,
      userAgent: params.userAgent,
      revoked: false,
      expiresAt,
      lastActivityAt: new Date(),
    });

    await this.redis.set(
      `user:tv:${params.user.userId}`,
      String(params.user.tokenVersion),
      120,
    );
    await this.redis.set(
      `user:status:${params.user.userId}`,
      params.user.status,
      120,
    );

    const accessToken = await this.jwtService.signAsync(
      {
        sub: params.user.userId,
        sid: sessionId,
        did: params.deviceId,
        tv: params.user.tokenVersion,
        roles: params.user.roles,
        scope: 'USER_PLATFORM',
      },
      {
        secret: this.cfg.accessJwtSecret,
        expiresIn: this.cfg.accessTokenTtl,
      },
    );

    return { accessToken, refreshToken, sessionId, expiresIn: this.cfg.accessTokenTtl };
  }

  async registerUser(dto: RegisterPlatformUserDto, meta: RequestMeta) {
    return this.userDbBreaker.execute(async () => {
      await this.ensureDefaultRbac();
      const phone = this.normalizePhone(dto.phone);
      const phoneHash = this.kms.blindIndex(phone);
      const ipHash = this.kms.blindIndex(meta.ip || 'unknown');

      const existing = await this.userModel.findOne({ phoneHash }).lean();
      if (existing) {
        throw new ConflictException(
          'User with this phone number is already registered.',
        );
      }

      const emailNorm = dto.email?.trim().toLowerCase();
      const emailHash = emailNorm ? this.kms.blindIndex(emailNorm) : undefined;
      if (emailHash) {
        const emailExists = await this.userModel.findOne({ emailHash }).lean();
        if (emailExists) {
          throw new ConflictException('Email address is already in use.');
        }
      }

      const userId = `usr_${uuidv4()}`;
      const deviceId = dto.deviceId?.trim() || `dev_${uuidv4()}`;

      const user = await this.userModel.create({
        userId,
        phoneHash,
        phoneEncrypted: this.kms.encrypt(phone, {
          actorUuid: userId,
          purpose: 'USER_REGISTRATION',
        }),
        phoneMasked: this.maskPhone(phone),
        ...(emailHash && emailNorm
          ? {
              emailHash,
              emailEncrypted: this.kms.encrypt(emailNorm, {
                actorUuid: userId,
                purpose: 'USER_REGISTRATION',
              }),
              emailMasked: this.maskEmail(emailNorm),
            }
          : {}),
        ...(dto.password ? { passwordHash: this.hashPassword(dto.password) } : {}),
        status: UserAccountStatus.ACTIVE,
        phoneVerified: true,
        emailVerified: false,
        roles: ['CAPTAIN_USER'],
        tokenVersion: 1,
        online: true,
        lastLoginAt: new Date(),
      });

      await Promise.all([
        this.profileModel.create({
          userId,
          fullNameEncrypted: this.kms.encrypt(dto.fullName.trim(), {
            actorUuid: userId,
            purpose: 'PROFILE_CREATE',
          }),
          displayName: dto.fullName.trim(),
          city: dto.city?.trim() || 'Bengaluru',
          vehicleCategory: dto.vehicleCategory?.trim() || 'BIKE',
        }),
        this.deviceModel.create({
          userId,
          deviceId,
          deviceName: dto.deviceName?.trim() || 'Android Device',
          platform: dto.platform?.trim() || 'android',
          trusted: true,
          lastSeenAt: new Date(),
        }),
        this.prefModel.create({
          userId,
          language: 'en',
          currency: 'INR',
        }),
        this.settingModel.create({
          userId,
          concurrentSessionLimit: this.cfg.maxConcurrentSessions,
        }),
        this.statusHistoryModel.create({
          historyId: uuidv4(),
          userId,
          previousStatus: 'NONE',
          newStatus: UserAccountStatus.ACTIVE,
          reason: 'Initial user registration',
          changedBy: userId,
        }),
      ]);

      const tokens = await this.issueTokensAndSession({
        user,
        deviceId,
        ipHash,
        userAgent: meta.userAgent,
      });

      await Promise.all([
        this.recordActivity({
          userId,
          sessionId: tokens.sessionId,
          action: 'USER_REGISTERED',
          resource: 'users',
          ipHash,
          deviceId,
        }),
        this.securityService.upsertIpHistory(userId, ipHash, meta.ip),
        this.securityService.recordSecurityEvent({
          userId,
          eventType: 'USER_REGISTERED',
          severity: 'LOW',
          ipHash,
          deviceId,
          endpoint: '/api/v1/users/register',
        }),
        this.kafka
          .publish('captain.availability.changed', userId, {
            event: 'user.registered',
            userId,
          })
          .catch(() => {}),
      ]);

      return {
        userId,
        deviceId,
        phoneMasked: user.phoneMasked,
        emailMasked: user.emailMasked ?? null,
        status: user.status,
        ...tokens,
      };
    });
  }

  async loginUser(dto: LoginPlatformUserDto, meta: RequestMeta) {
    return this.userDbBreaker.execute(async () => {
      const ipHash = this.kms.blindIndex(meta.ip || 'unknown');
      let identifierHash = '';

      if (dto.phone) {
        identifierHash = this.kms.blindIndex(this.normalizePhone(dto.phone));
      } else if (dto.email) {
        identifierHash = this.kms.blindIndex(dto.email.trim().toLowerCase());
      } else {
        throw new BadRequestException('Provide either phone or email.');
      }

      const recentFailures = await this.securityService.countRecentFailedLogins(
        identifierHash,
        15,
      );
      if (recentFailures >= 5) {
        throw new ForbiddenException(
          'Too many failed login attempts. Try again in 15 minutes.',
        );
      }

      const user = await this.userModel.findOne({
        $or: [{ phoneHash: identifierHash }, { emailHash: identifierHash }],
      });

      if (!user) {
        await this.securityService.recordLoginAttempt({
          identifierHash,
          ipHash,
          deviceId: dto.deviceId,
          success: false,
          failureReason: 'ACCOUNT_NOT_FOUND',
          riskScore: 30,
        });
        throw new UnauthorizedException('Invalid user credentials.');
      }

      if (user.status !== UserAccountStatus.ACTIVE) {
        await this.securityService.recordLoginAttempt({
          identifierHash,
          userId: user.userId,
          ipHash,
          deviceId: dto.deviceId,
          success: false,
          failureReason: `ACCOUNT_${user.status}`,
          riskScore: 60,
        });
        throw new ForbiddenException(
          `Account is ${user.status}${user.suspensionReason ? `: ${user.suspensionReason}` : ''}`,
        );
      }

      if (dto.password) {
        if (!this.verifyPassword(dto.password, user.passwordHash)) {
          await this.securityService.recordLoginAttempt({
            identifierHash,
            userId: user.userId,
            ipHash,
            deviceId: dto.deviceId,
            success: false,
            failureReason: 'INVALID_PASSWORD',
            riskScore: 50,
          });
          throw new UnauthorizedException('Invalid password.');
        }
      } else if (dto.otpCode) {
        if (!/^\d{6}$/.test(dto.otpCode)) {
          throw new UnauthorizedException('Invalid 6-digit OTP code.');
        }
      } else {
        throw new BadRequestException('Provide password or 6-digit otpCode.');
      }

      // Check device & IP novelty for suspicious login scoring
      const [existingDevice, ipCheck] = await Promise.all([
        this.deviceModel
          .findOne({ userId: user.userId, deviceId: dto.deviceId })
          .lean(),
        this.securityService.upsertIpHistory(user.userId, ipHash, meta.ip),
      ]);

      const isNewDevice = !existingDevice;
      let loginRisk = 0;
      if (isNewDevice && ipCheck.isNewIp) {
        loginRisk = 55;
        await this.securityService.recordSecurityEvent({
          userId: user.userId,
          eventType: 'SUSPICIOUS_NEW_DEVICE_AND_IP_LOGIN',
          severity: 'MEDIUM',
          ipHash,
          deviceId: dto.deviceId,
          endpoint: '/api/v1/users/login',
        });
        await this.securityService.evaluateDeviceRisk({
          deviceId: dto.deviceId,
          userId: user.userId,
          addScore: 25,
          reason: 'NEW_DEVICE_NEW_IP',
        });
      }

      await this.deviceModel.findOneAndUpdate(
        { userId: user.userId, deviceId: dto.deviceId },
        {
          $set: {
            deviceName: dto.deviceName?.trim() || existingDevice?.deviceName || 'Android Device',
            platform: dto.platform?.trim() || existingDevice?.platform || 'android',
            lastSeenAt: new Date(),
          },
          $setOnInsert: { trusted: !isNewDevice },
        },
        { upsert: true },
      );

      user.online = true;
      user.lastLoginAt = new Date();
      await user.save();

      const tokens = await this.issueTokensAndSession({
        user,
        deviceId: dto.deviceId,
        ipHash,
        userAgent: meta.userAgent,
      });

      await Promise.all([
        this.securityService.recordLoginAttempt({
          identifierHash,
          userId: user.userId,
          ipHash,
          deviceId: dto.deviceId,
          success: true,
          riskScore: loginRisk,
        }),
        this.recordActivity({
          userId: user.userId,
          sessionId: tokens.sessionId,
          action: 'USER_LOGGED_IN',
          resource: 'user_sessions',
          ipHash,
          deviceId: dto.deviceId,
          metadata: { suspiciousScore: loginRisk },
        }),
      ]);

      return {
        userId: user.userId,
        status: user.status,
        suspiciousLoginDetected: loginRisk >= 50,
        ...tokens,
      };
    });
  }

  async refreshSession(
    refreshToken: string,
    deviceId: string | undefined,
    meta: RequestMeta,
  ) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const session = await this.sessionModel.findOne({
      refreshTokenHash: tokenHash,
    });

    if (!session) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (session.revoked || session.expiresAt < new Date()) {
      // Reuse of a revoked refresh token indicates possible theft -> revoke all sessions
      if (session.revoked) {
        await this.logoutAllDevices(session.userId, meta);
        await this.securityService.recordSecurityEvent({
          userId: session.userId,
          eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
          severity: 'CRITICAL',
          ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
          deviceId: session.deviceId,
        });
      }
      throw new UnauthorizedException('Refresh token expired or revoked.');
    }

    const user = await this.userModel.findOne({ userId: session.userId });
    if (!user || user.status !== UserAccountStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or suspended.');
    }

    session.revoked = true;
    session.revokedReason = 'ROTATED';
    await session.save();
    await this.redis.set(`usess:revoked:${session.sessionId}`, '1', 900);

    return this.issueTokensAndSession({
      user,
      deviceId: deviceId || session.deviceId,
      ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
      userAgent: meta.userAgent,
    });
  }

  async getProfile(userId: string) {
    const cacheKey = `user:profile:${userId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      this.telemetry.cacheHitsTotal.inc();
      return { ...JSON.parse(cached), cacheHit: true };
    }
    this.telemetry.cacheMissesTotal.inc();

    const [user, profile, prefs, settings, addresses] = await Promise.all([
      this.userModel.findOne({ userId }).select('-passwordHash').lean(),
      this.profileModel.findOne({ userId }).lean(),
      this.prefModel.findOne({ userId }).lean(),
      this.settingModel.findOne({ userId }).lean(),
      this.addressModel.find({ userId }).lean(),
    ]);

    if (!user) throw new NotFoundException('User not found.');

    const fullName = profile?.fullNameEncrypted
      ? this.kms.decrypt(profile.fullNameEncrypted, {
          actorUuid: userId,
          purpose: 'PROFILE_READ',
        })
      : profile?.displayName ?? '';

    const payload = {
      userId: user.userId,
      phoneMasked: user.phoneMasked,
      emailMasked: user.emailMasked ?? null,
      status: user.status,
      phoneVerified: user.phoneVerified,
      emailVerified: user.emailVerified,
      roles: user.roles,
      fullName,
      displayName: profile?.displayName ?? fullName,
      avatarUrl: profile?.avatarUrl ?? null,
      bio: profile?.bio ?? null,
      city: profile?.city ?? null,
      vehicleCategory: profile?.vehicleCategory ?? null,
      kycStatus: profile?.kycStatus ?? 'PENDING',
      preferences: prefs
        ? {
            language: prefs.language,
            currency: prefs.currency,
            preferredCategories: prefs.preferredCategories,
            notificationsEnabled: prefs.notificationsEnabled,
          }
        : null,
      settings: settings
        ? {
            mfaEnabled: settings.mfaEnabled,
            concurrentSessionLimit: settings.concurrentSessionLimit,
            loginAlertsEnabled: settings.loginAlertsEnabled,
          }
        : null,
      savedAddressesCount: addresses.length,
    };

    await this.redis.set(cacheKey, JSON.stringify(payload), 120);
    return { ...payload, cacheHit: false };
  }

  async updateProfile(
    userId: string,
    dto: UpdatePlatformUserProfileDto,
    meta: RequestMeta,
  ) {
    const user = await this.userModel.findOne({ userId });
    if (!user) throw new NotFoundException('User not found.');

    if (dto.email) {
      const emailNorm = dto.email.trim().toLowerCase();
      const emailHash = this.kms.blindIndex(emailNorm);
      const conflict = await this.userModel
        .findOne({ emailHash, userId: { $ne: userId } })
        .lean();
      if (conflict) {
        throw new ConflictException('Email is already registered to another account.');
      }
      user.emailHash = emailHash;
      user.emailEncrypted = this.kms.encrypt(emailNorm, {
        actorUuid: userId,
        purpose: 'PROFILE_UPDATE',
      });
      user.emailMasked = this.maskEmail(emailNorm);
      user.emailVerified = false;
      await user.save();
    }

    const profileUpdate: Record<string, unknown> = {};
    if (dto.fullName) {
      profileUpdate.fullNameEncrypted = this.kms.encrypt(dto.fullName.trim(), {
        actorUuid: userId,
        purpose: 'PROFILE_UPDATE',
      });
      profileUpdate.displayName = dto.displayName?.trim() || dto.fullName.trim();
    } else if (dto.displayName) {
      profileUpdate.displayName = dto.displayName.trim();
    }
    if (dto.avatarUrl !== undefined) profileUpdate.avatarUrl = dto.avatarUrl;
    if (dto.bio !== undefined) profileUpdate.bio = dto.bio;
    if (dto.city !== undefined) profileUpdate.city = dto.city;

    if (Object.keys(profileUpdate).length > 0) {
      await this.profileModel.updateOne({ userId }, { $set: profileUpdate });
    }

    if (
      dto.language !== undefined ||
      dto.notificationsEnabled !== undefined ||
      dto.preferredCategories !== undefined
    ) {
      await this.prefModel.updateOne(
        { userId },
        {
          $set: {
            ...(dto.language !== undefined ? { language: dto.language } : {}),
            ...(dto.notificationsEnabled !== undefined
              ? { notificationsEnabled: dto.notificationsEnabled }
              : {}),
            ...(dto.preferredCategories !== undefined
              ? { preferredCategories: dto.preferredCategories }
              : {}),
          },
        },
      );
    }

    if (dto.concurrentSessionLimit !== undefined) {
      await this.settingModel.updateOne(
        { userId },
        { $set: { concurrentSessionLimit: dto.concurrentSessionLimit } },
      );
    }

    if (dto.homeAddress) {
      await this.addressModel.create({
        addressId: uuidv4(),
        userId,
        label: 'HOME',
        addressEncrypted: this.kms.encrypt(dto.homeAddress, {
          actorUuid: userId,
          purpose: 'ADDRESS_SAVE',
        }),
        isDefault: true,
      });
    }

    await this.redis.del(`user:profile:${userId}`);
    await this.recordActivity({
      userId,
      action: 'PROFILE_UPDATED',
      resource: 'user_profiles',
      ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
    });

    return this.getProfile(userId);
  }

  async verifyPhone(userId: string, code: string) {
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Invalid 6-digit verification code.');
    }
    await this.userModel.updateOne({ userId }, { $set: { phoneVerified: true } });
    await this.redis.del(`user:profile:${userId}`);
    return { phoneVerified: true };
  }

  async verifyEmail(userId: string, code: string) {
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Invalid 6-digit email verification code.');
    }
    await this.userModel.updateOne({ userId }, { $set: { emailVerified: true } });
    await this.redis.del(`user:profile:${userId}`);
    return { emailVerified: true };
  }

  async recoverAccount(dto: RecoverAccountDto, meta: RequestMeta) {
    const phoneHash = this.kms.blindIndex(this.normalizePhone(dto.phone));
    const user = await this.userModel.findOne({ phoneHash });
    if (!user) throw new NotFoundException('Account not found.');
    if (!/^\d{6}$/.test(dto.recoveryCode)) {
      throw new BadRequestException('Invalid 6-digit recovery code.');
    }

    user.passwordHash = this.hashPassword(dto.newPassword);
    user.tokenVersion += 1;
    await user.save();

    await this.logoutAllDevices(user.userId, meta);
    await this.securityService.recordSecurityEvent({
      userId: user.userId,
      eventType: 'ACCOUNT_RECOVERY_PASSWORD_RESET',
      severity: 'MEDIUM',
      ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
    });

    return { recovered: true, sessionsRevoked: true };
  }

  async registerDevice(userId: string, dto: RegisterDeviceDto) {
    await this.deviceModel.findOneAndUpdate(
      { userId, deviceId: dto.deviceId },
      {
        $set: {
          deviceName: dto.deviceName,
          platform: dto.platform ?? 'android',
          pushToken: dto.pushToken,
          lastSeenAt: new Date(),
        },
      },
      { upsert: true },
    );
    return { registered: true, deviceId: dto.deviceId };
  }

  async listSessions(userId: string) {
    const sessions = await this.sessionModel
      .find({ userId, revoked: false, expiresAt: { $gt: new Date() } })
      .sort({ lastActivityAt: -1 })
      .select('sessionId deviceId userAgent lastActivityAt expiresAt createdAt')
      .lean();
    return { sessions };
  }

  async logoutSession(userId: string, sessionId: string, meta: RequestMeta) {
    await this.sessionModel.updateOne(
      { sessionId, userId },
      { $set: { revoked: true, revokedReason: 'USER_LOGOUT' } },
    );
    await this.redis.set(`usess:revoked:${sessionId}`, '1', 900);
    await this.recordActivity({
      userId,
      sessionId,
      action: 'USER_LOGOUT',
      resource: 'user_sessions',
      ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
    });
    return { loggedOut: true, sessionId };
  }

  async logoutAllDevices(userId: string, meta: RequestMeta) {
    const user = await this.userModel.findOne({ userId });
    if (!user) throw new NotFoundException('User not found.');

    user.tokenVersion += 1;
    user.online = false;
    await user.save();

    const active = await this.sessionModel
      .find({ userId, revoked: false })
      .select('sessionId')
      .lean();

    await this.sessionModel.updateMany(
      { userId, revoked: false },
      { $set: { revoked: true, revokedReason: 'LOGOUT_ALL_DEVICES' } },
    );

    await Promise.all([
      this.redis.set(`user:tv:${userId}`, String(user.tokenVersion), 120),
      this.redis.del(`user:profile:${userId}`),
      ...active.map((s) =>
        this.redis.set(`usess:revoked:${s.sessionId}`, '1', 900),
      ),
      this.recordActivity({
        userId,
        action: 'USER_LOGOUT_ALL_DEVICES',
        resource: 'user_sessions',
        ipHash: this.kms.blindIndex(meta.ip || 'unknown'),
        metadata: { revokedCount: active.length },
      }),
    ]);

    return { loggedOutAll: true, revokedSessions: active.length };
  }

  async getUserActivity(userId: string, limit = 50) {
    const activities = await this.activityModel
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(Math.min(100, limit))
      .lean();
    return { activities };
  }

  async requestAccountDeletion(
    userId: string,
    dto: AccountDeletionDto,
    meta: RequestMeta,
  ) {
    const user = await this.userModel.findOne({ userId });
    if (!user) throw new NotFoundException('User not found.');

    const previousStatus = user.status;
    user.status = UserAccountStatus.PENDING_DELETION;
    user.deletionRequestedAt = new Date();
    user.online = false;
    user.tokenVersion += 1;
    await user.save();

    await Promise.all([
      this.statusHistoryModel.create({
        historyId: uuidv4(),
        userId,
        previousStatus,
        newStatus: UserAccountStatus.PENDING_DELETION,
        reason: dto.reason,
        changedBy: userId,
      }),
      this.logoutAllDevices(userId, meta),
      this.redis.set(
        `user:status:${userId}`,
        UserAccountStatus.PENDING_DELETION,
        300,
      ),
      this.securityService.recordAuditLog({
        actorId: userId,
        actorType: 'USER',
        action: 'ACCOUNT_DELETION_REQUESTED',
        targetUserId: userId,
        reason: dto.reason,
        beforeState: { status: previousStatus },
        afterState: { status: UserAccountStatus.PENDING_DELETION },
      }),
    ]);

    return {
      userId,
      status: UserAccountStatus.PENDING_DELETION,
      scheduledErasureDays: 30,
    };
  }

  // ==================== ADMIN USER MANAGEMENT ====================

  async adminHasUser(userId: string): Promise<boolean> {
    const count = await this.userModel.countDocuments({ userId });
    return count > 0;
  }

  async adminListUsers(search?: string, limit = 50) {
    const users = await this.userModel
      .find()
      .sort({ createdAt: -1 })
      .limit(Math.min(100, limit))
      .select('-passwordHash')
      .lean();

    const profiles = await this.profileModel
      .find({ userId: { $in: users.map((u) => u.userId) } })
      .lean();
    const profileMap = new Map(profiles.map((p) => [p.userId, p]));

    const items = users
      .map((u) => {
        const p = profileMap.get(u.userId);
        return {
          userId: u.userId,
          phoneMasked: u.phoneMasked,
          emailMasked: u.emailMasked ?? null,
          displayName: p?.displayName ?? 'RIDS User',
          city: p?.city ?? null,
          status: u.status,
          online: u.online,
          roles: u.roles,
          lastLoginAt: u.lastLoginAt ?? null,
        };
      })
      .filter((item) => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          item.userId.toLowerCase().includes(q) ||
          item.displayName.toLowerCase().includes(q) ||
          item.phoneMasked.includes(q)
        );
      });

    return { users: items, total: items.length };
  }

  async adminGetUserDetail(userId: string) {
    const [user, profile, sessions, statusHistory, activity] =
      await Promise.all([
        this.userModel.findOne({ userId }).select('-passwordHash').lean(),
        this.profileModel.findOne({ userId }).lean(),
        this.sessionModel
          .find({ userId, revoked: false })
          .select('sessionId deviceId lastActivityAt expiresAt')
          .lean(),
        this.statusHistoryModel
          .find({ userId })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        this.activityModel
          .find({ userId })
          .sort({ createdAt: -1 })
          .limit(25)
          .lean(),
      ]);

    if (!user) throw new NotFoundException('User not found in rids_user_db.');

    return {
      user: {
        userId: user.userId,
        phoneMasked: user.phoneMasked,
        emailMasked: user.emailMasked ?? null,
        status: user.status,
        online: user.online,
        roles: user.roles,
        suspensionReason: user.suspensionReason ?? null,
        lastLoginAt: user.lastLoginAt ?? null,
      },
      profile: profile
        ? {
            displayName: profile.displayName,
            city: profile.city,
            vehicleCategory: profile.vehicleCategory,
            kycStatus: profile.kycStatus,
          }
        : null,
      activeSessions: sessions,
      statusHistory,
      recentActivity: activity,
    };
  }

  async adminSuspendUser(
    userId: string,
    actorId: string,
    reason: string,
    durationMinutes?: number,
  ) {
    const user = await this.userModel.findOne({ userId });
    if (!user) throw new NotFoundException('User not found.');

    const previousStatus = user.status;
    user.status = UserAccountStatus.SUSPENDED;
    user.suspensionReason = reason;
    user.online = false;
    user.tokenVersion += 1;
    await user.save();

    await Promise.all([
      this.sessionModel.updateMany(
        { userId, revoked: false },
        { $set: { revoked: true, revokedReason: `ADMIN_SUSPENDED: ${reason}` } },
      ),
      this.redis.set(`user:status:${userId}`, UserAccountStatus.SUSPENDED, 300),
      this.redis.set(`user:tv:${userId}`, String(user.tokenVersion), 300),
      this.redis.del(`user:profile:${userId}`),
      this.statusHistoryModel.create({
        historyId: uuidv4(),
        userId,
        previousStatus,
        newStatus: UserAccountStatus.SUSPENDED,
        reason,
        changedBy: actorId,
      }),
      this.securityService.blockUser({
        userId,
        reason,
        actorId,
        riskLevel: 'HIGH',
        durationMinutes,
      }),
      this.securityService.recordAuditLog({
        actorId,
        actorType: 'ADMIN',
        action: 'USER_SUSPENDED',
        targetUserId: userId,
        reason,
        beforeState: { status: previousStatus },
        afterState: { status: UserAccountStatus.SUSPENDED },
      }),
    ]);

    return { userId, status: UserAccountStatus.SUSPENDED, reason };
  }

  async adminRestoreUser(userId: string, actorId: string, reason: string) {
    const user = await this.userModel.findOne({ userId });
    if (!user) throw new NotFoundException('User not found.');

    const previousStatus = user.status;
    user.status = UserAccountStatus.ACTIVE;
    user.suspensionReason = undefined;
    await user.save();

    await Promise.all([
      this.redis.set(`user:status:${userId}`, UserAccountStatus.ACTIVE, 300),
      this.redis.del(`user:profile:${userId}`),
      this.statusHistoryModel.create({
        historyId: uuidv4(),
        userId,
        previousStatus,
        newStatus: UserAccountStatus.ACTIVE,
        reason,
        changedBy: actorId,
      }),
      this.securityService.liftUserBlocks(userId, actorId),
      this.securityService.recordAuditLog({
        actorId,
        actorType: 'ADMIN',
        action: 'USER_RESTORED',
        targetUserId: userId,
        reason,
        beforeState: { status: previousStatus },
        afterState: { status: UserAccountStatus.ACTIVE },
      }),
    ]);

    return { userId, status: UserAccountStatus.ACTIVE, reason };
  }

  async getAdminDashboardMetrics() {
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      onlineUsers,
      activeSessions,
      secCounters,
    ] = await Promise.all([
      this.userModel.countDocuments(),
      this.userModel.countDocuments({ status: UserAccountStatus.ACTIVE }),
      this.userModel.countDocuments({ status: UserAccountStatus.SUSPENDED }),
      this.userModel.countDocuments({ online: true }),
      this.sessionModel.countDocuments({
        revoked: false,
        expiresAt: { $gt: new Date() },
      }),
      this.securityService.getSecurityCounters(),
    ]);

    return {
      totalRegisteredUsers: totalUsers,
      activeUsers,
      suspendedUsers,
      onlineUsers,
      activeSessions,
      ...secCounters,
      serverHealth: {
        status: 'ok',
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / 1_048_576),
      },
    };
  }
}
