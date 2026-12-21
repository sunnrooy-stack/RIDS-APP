import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import * as crypto from 'node:crypto';
import { Connection, Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainAccountStatus,
  CaptainAuditLog,
  CaptainAuditLogDocument,
  CaptainConsent,
  CaptainConsentDocument,
  CaptainDevice,
  CaptainDeviceDocument,
  CaptainLocationHistory,
  CaptainLocationHistoryDocument,
  CaptainProfile,
  CaptainProfileDocument,
  CaptainSecurityLog,
  CaptainSecurityLogDocument,
  CaptainSession,
  CaptainSessionDocument,
  CaptainUser,
  CaptainUserDocument,
  CaptainWallet,
  CaptainWalletDocument,
} from '../database/schemas';
import { KmsEnvelopeService } from '../security/kms-envelope.service';
import { SecurityMonitoringService } from '../security/security-monitoring.service';

@Injectable()
export class CaptainIdentityAuthService {
  private readonly cfg = loadCaptainPlatformConfig();

  constructor(
    @InjectConnection(CAPTAIN_DB_CONNECTION)
    private readonly connection: Connection,
    @InjectModel(CaptainUser.name, CAPTAIN_DB_CONNECTION)
    private readonly userModel: Model<CaptainUserDocument>,
    @InjectModel(CaptainProfile.name, CAPTAIN_DB_CONNECTION)
    private readonly profileModel: Model<CaptainProfileDocument>,
    @InjectModel(CaptainSession.name, CAPTAIN_DB_CONNECTION)
    private readonly sessionModel: Model<CaptainSessionDocument>,
    @InjectModel(CaptainDevice.name, CAPTAIN_DB_CONNECTION)
    private readonly deviceModel: Model<CaptainDeviceDocument>,
    @InjectModel(CaptainWallet.name, CAPTAIN_DB_CONNECTION)
    private readonly walletModel: Model<CaptainWalletDocument>,
    @InjectModel(CaptainConsent.name, CAPTAIN_DB_CONNECTION)
    private readonly consentModel: Model<CaptainConsentDocument>,
    @InjectModel(CaptainLocationHistory.name, CAPTAIN_DB_CONNECTION)
    private readonly locHistoryModel: Model<CaptainLocationHistoryDocument>,
    @InjectModel(CaptainAuditLog.name, CAPTAIN_DB_CONNECTION)
    private readonly auditModel: Model<CaptainAuditLogDocument>,
    @InjectModel(CaptainSecurityLog.name, CAPTAIN_DB_CONNECTION)
    private readonly securityModel: Model<CaptainSecurityLogDocument>,
    private readonly jwtService: JwtService,
    private readonly kms: KmsEnvelopeService,
    private readonly redis: RedisClusterService,
    private readonly monitoring: SecurityMonitoringService,
  ) {}

  async registerCaptain(input: {
    phone: string;
    fullName: string;
    workingCity: string;
    email?: string;
    serviceCategories?: string[];
    termsAccepted: boolean;
    ipAddress?: string;
  }) {
    if (!input.termsAccepted) {
      throw new BadRequestException('Captain terms and privacy consent required.');
    }

    const phoneHash = this.kms.blindIndex(input.phone);
    const existing = await this.userModel.findOne({ phoneHash }).lean();
    if (existing) {
      throw new ConflictException('Captain with this mobile number already exists.');
    }

    const captainUuid = uuidv4();
    const session = await this.connection.startSession();

    try {
      await session.withTransaction(async () => {
        const [user] = await this.userModel.create(
          [
            {
              captainUuid,
              phoneHash,
              phoneEncrypted: this.kms.encrypt(input.phone, {
                actorUuid: captainUuid,
                purpose: 'CAPTAIN_REGISTER',
              }),
              phoneMasked: this.kms.maskPhone(input.phone),
              ...(input.email
                ? {
                    emailHash: this.kms.blindIndex(input.email),
                    emailEncrypted: this.kms.encrypt(input.email, {
                      actorUuid: captainUuid,
                      purpose: 'CAPTAIN_REGISTER',
                    }),
                  }
                : {}),
              accountStatus: CaptainAccountStatus.PENDING_VERIFICATION,
              roles: ['CAPTAIN'],
            },
          ],
          { session },
        );

        await this.profileModel.create(
          [
            {
              captainUserId: user._id,
              captainUuid,
              displayName: input.fullName.trim().split(/\s+/)[0] || 'Captain',
              fullNameEncrypted: this.kms.encrypt(input.fullName.trim(), {
                actorUuid: captainUuid,
                purpose: 'CAPTAIN_REGISTER',
              }),
              workingCity: input.workingCity,
              serviceCategories: input.serviceCategories ?? ['BIKE'],
            },
          ],
          { session },
        );

        await this.walletModel.create(
          [{ captainUserId: user._id, captainUuid, currency: 'INR' }],
          { session },
        );

        await this.consentModel.create(
          [
            {
              captainUuid,
              consentType: 'TERMS_OF_SERVICE',
              policyVersion: '2026.1',
              granted: true,
              ipHash: input.ipAddress ? this.kms.sha256(input.ipAddress) : undefined,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.logAudit({
      actorUuid: captainUuid,
      actorRole: 'CAPTAIN',
      action: 'CAPTAIN_REGISTERED',
      collectionName: 'captain_users',
      targetUuid: captainUuid,
    });

    return {
      captainUuid,
      phoneMasked: this.kms.maskPhone(input.phone),
      accountStatus: CaptainAccountStatus.PENDING_VERIFICATION,
    };
  }

  async requestOtp(phone: string, ipAddress = '0.0.0.0') {
    const phoneHash = this.kms.blindIndex(phone);
    const user = await this.userModel.findOne({ phoneHash });
    if (!user) throw new NotFoundException('Captain account not registered.');

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new HttpException(
        'Account temporarily locked due to repeated failed attempts.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = this.kms.sha256(`${salt}:${otp}`);
    await this.redis.set(
      `otp:${user.captainUuid}`,
      JSON.stringify({ salt, otpHash, ipHash: this.kms.sha256(ipAddress) }),
      300,
    );

    return {
      captainUuid: user.captainUuid,
      expiresInSeconds: 300,
      ...(this.cfg.nodeEnv === 'test' || process.env.OTP_EXPOSE_IN_SANDBOX === 'true'
        ? { sandboxOtp: otp }
        : {}),
    };
  }

  async verifyOtpAndIssueTokens(input: {
    phone: string;
    otp: string;
    deviceUuid: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const phoneHash = this.kms.blindIndex(input.phone);
    const user = await this.userModel.findOne({ phoneHash });
    if (!user) throw new UnauthorizedException('Invalid credentials.');

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new ForbiddenException(
        'Account temporarily quarantined due to brute-force protection.',
      );
    }

    const storedRaw = await this.redis.get(`otp:${user.captainUuid}`);
    if (!storedRaw) {
      await this.handleFailedLogin(user, input.ipAddress);
      throw new UnauthorizedException('OTP expired or invalid.');
    }

    const stored = JSON.parse(storedRaw) as { salt: string; otpHash: string };
    const suppliedHash = this.kms.sha256(`${stored.salt}:${input.otp}`);
    const match = crypto.timingSafeEqual(
      Buffer.from(suppliedHash),
      Buffer.from(stored.otpHash),
    );

    if (!match) {
      await this.handleFailedLogin(user, input.ipAddress);
      throw new UnauthorizedException('Invalid OTP.');
    }

    await this.redis.set(`otp:${user.captainUuid}`, '', 1);
    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();

    const knownDevice = await this.deviceModel
      .findOne({ captainUuid: user.captainUuid, deviceUuid: input.deviceUuid })
      .lean();
    const isUnusualDevice = !knownDevice;
    if (isUnusualDevice) {
      await this.monitoring.raiseIncident({
        subjectUuid: user.captainUuid,
        category: 'UNUSUAL_DEVICE_ACCESS',
        severity: 'MEDIUM',
        evidenceSummary: `Login from new device ${input.deviceUuid}; requiring step-up verification without permanent ban.`,
      });
    }

    return this.mintSessionPair(user, input.deviceUuid, input.ipAddress, input.userAgent, {
      riskStepUpRequired: isUnusualDevice,
    });
  }

  private async handleFailedLogin(user: CaptainUserDocument, ipAddress?: string) {
    user.failedLoginAttempts = (user.failedLoginAttempts ?? 0) + 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      await this.monitoring.raiseIncident({
        subjectUuid: user.captainUuid,
        category: 'REPEATED_FAILED_LOGINS',
        severity: 'HIGH',
        evidenceSummary: `5+ failed OTP attempts from IP hash ${this.kms.sha256(ipAddress ?? 'unknown')}`,
      });
    }
    await user.save();
  }

  private async mintSessionPair(
    user: CaptainUserDocument,
    deviceUuid: string,
    ipAddress?: string,
    userAgent?: string,
    extra: { riskStepUpRequired?: boolean } = {},
  ) {
    const sessionId = uuidv4();
    const tokenFamily = uuidv4();
    const rawRefresh = crypto.randomBytes(48).toString('base64url');
    const refreshTokenHash = this.kms.sha256(rawRefresh);

    await this.sessionModel.create({
      captainUserId: user._id,
      captainUuid: user.captainUuid,
      sessionId,
      tokenFamily,
      refreshTokenHash,
      deviceId: deviceUuid,
      ipHash: ipAddress ? this.kms.sha256(ipAddress) : undefined,
      userAgent,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const accessToken = this.jwtService.sign(
      {
        sub: user.captainUuid,
        actorUuid: user.captainUuid,
        roles: user.roles,
        scope: 'CAPTAIN_DB',
        sessionId,
      },
      { secret: this.cfg.jwtSecret, expiresIn: '10m' },
    );

    return {
      captainUuid: user.captainUuid,
      accessToken,
      refreshToken: rawRefresh,
      sessionId,
      expiresIn: '10m',
      ...extra,
    };
  }

  async rotateRefreshToken(rawRefreshToken: string) {
    const tokenHash = this.kms.sha256(rawRefreshToken);

    const replayed = await this.sessionModel.findOne({
      previousRefreshTokenHash: tokenHash,
    });
    if (replayed) {
      await this.sessionModel.updateMany(
        { tokenFamily: replayed.tokenFamily },
        { $set: { revoked: true } },
      );
      await this.redis.set(`revoked_session:${replayed.sessionId}`, '1', 86400);
      await this.monitoring.raiseIncident({
        subjectUuid: replayed.captainUuid,
        category: 'TOKEN_REUSE_REPLAY',
        severity: 'CRITICAL',
        evidenceSummary: `Rotated refresh token replay detected on family ${replayed.tokenFamily}. Family revoked.`,
      });
      throw new UnauthorizedException(
        'SECURITY ALERT: Refresh token reuse detected. Session family revoked.',
      );
    }

    const session = await this.sessionModel.findOne({ refreshTokenHash: tokenHash });
    if (!session || session.revoked || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Invalid or revoked refresh token.');
    }

    const user = await this.userModel.findOne({ captainUuid: session.captainUuid });
    if (!user || user.accountStatus === CaptainAccountStatus.ANONYMIZED) {
      throw new UnauthorizedException('Account unavailable.');
    }

    const nextRawRefresh = crypto.randomBytes(48).toString('base64url');
    session.previousRefreshTokenHash = tokenHash;
    session.refreshTokenHash = this.kms.sha256(nextRawRefresh);
    await session.save();

    const accessToken = this.jwtService.sign(
      {
        sub: user.captainUuid,
        actorUuid: user.captainUuid,
        roles: user.roles,
        scope: 'CAPTAIN_DB',
        sessionId: session.sessionId,
      },
      { secret: this.cfg.jwtSecret, expiresIn: '10m' },
    );

    return {
      accessToken,
      refreshToken: nextRawRefresh,
      sessionId: session.sessionId,
      expiresIn: '10m',
    };
  }

  issueAdminMfaVerifiedToken(input: {
    adminUuid: string;
    roles: ('ADMIN' | 'SUPER_ADMIN' | 'CAPTAIN_COMPLIANCE' | 'CAPTAIN_FINANCE')[];
    totpSecret: string;
    totpCode: string;
  }) {
    if (!this.kms.verifyTotp(input.totpSecret, input.totpCode)) {
      throw new BadRequestException('Invalid administrator MFA TOTP code.');
    }
    const sessionId = uuidv4();
    const accessToken = this.jwtService.sign(
      {
        sub: input.adminUuid,
        actorUuid: input.adminUuid,
        roles: input.roles,
        scope: 'CAPTAIN_ADMIN',
        sessionId,
        mfaVerified: true,
      },
      { secret: this.cfg.jwtSecret, expiresIn: '5m' },
    );
    return { accessToken, sessionId, expiresIn: '5m', mfaVerified: true };
  }

  async getCaptainProfile(captainUuid: string, includeDecryptedPii = false) {
    const user = await this.userModel.findOne({ captainUuid }).lean();
    if (!user) throw new NotFoundException('Captain user not found.');
    const profile = await this.profileModel.findOne({ captainUuid }).lean();

    return {
      captainUuid: user.captainUuid,
      accountStatus: user.accountStatus,
      phoneMasked: user.phoneMasked,
      ...(includeDecryptedPii
        ? {
            phone: this.kms.decrypt(user.phoneEncrypted, {
              actorUuid: captainUuid,
              purpose: 'PROFILE_READ',
            }),
            fullName: profile
              ? this.kms.decrypt(profile.fullNameEncrypted, {
                  actorUuid: captainUuid,
                  purpose: 'PROFILE_READ',
                })
              : undefined,
          }
        : {}),
      profile: profile
        ? {
            displayName: profile.displayName,
            workingCity: profile.workingCity,
            serviceCategories: profile.serviceCategories,
            preferredLanguage: profile.preferredLanguage,
            ratingAverage: profile.ratingAverage,
            completedRidesCount: profile.completedRidesCount,
          }
        : null,
    };
  }

  async upsertDevice(input: {
    captainUuid: string;
    deviceUuid: string;
    platform?: string;
    deviceModel?: string;
    fcmToken?: string;
  }) {
    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    return this.deviceModel.findOneAndUpdate(
      { captainUuid: input.captainUuid, deviceUuid: input.deviceUuid },
      {
        $set: {
          captainUserId: user._id,
          platform: input.platform ?? 'ANDROID',
          deviceModel: input.deviceModel,
          ...(input.fcmToken
            ? { fcmTokenEncrypted: this.kms.encrypt(input.fcmToken) }
            : {}),
          lastSeenAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );
  }

  async executePrivacyAnonymization(captainUuid: string, actorUuid: string) {
    const anonPhone = `ANON-${captainUuid.slice(0, 8)}`;
    await this.userModel.updateOne(
      { captainUuid },
      {
        $set: {
          phoneHash: this.kms.blindIndex(anonPhone),
          phoneEncrypted: this.kms.encrypt(anonPhone),
          phoneMasked: 'DELETED',
          emailHash: undefined,
          emailEncrypted: undefined,
          accountStatus: CaptainAccountStatus.ANONYMIZED,
          anonymizedAt: new Date(),
        },
      },
    );
    await this.profileModel.updateOne(
      { captainUuid },
      {
        $set: {
          displayName: 'Deleted Captain',
          fullNameEncrypted: this.kms.encrypt('Deleted Captain'),
          addressEncrypted: undefined,
          dobEncrypted: undefined,
          emergencyContactEncrypted: undefined,
        },
      },
    );
    await this.sessionModel.updateMany({ captainUuid }, { $set: { revoked: true } });
    await this.locHistoryModel.deleteMany({ captainUuid });

    await this.logSecurity({
      captainUuid,
      eventType: 'PRIVACY_ANONYMIZED',
      severity: 'HIGH',
      message: `Captain PII anonymized and GPS history purged by ${actorUuid}.`,
    });

    return { captainUuid, status: CaptainAccountStatus.ANONYMIZED };
  }

  async logAudit(entry: {
    actorUuid: string;
    actorRole: string;
    action: string;
    collectionName: string;
    targetUuid?: string;
    diffSummary?: Record<string, unknown>;
  }) {
    return this.auditModel.create({
      auditUuid: uuidv4(),
      ...entry,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    });
  }

  async logSecurity(entry: {
    captainUuid?: string;
    eventType: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    sourceIpHash?: string;
    message: string;
  }) {
    const expiresAt = new Date(
      Date.now() + this.cfg.securityLogRetentionDays * 24 * 60 * 60 * 1000,
    );
    return this.securityModel.create({
      eventUuid: uuidv4(),
      ...entry,
      expiresAt,
    });
  }
}
