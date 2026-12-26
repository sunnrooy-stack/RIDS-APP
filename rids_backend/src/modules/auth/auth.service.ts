import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { dispatchFast2SmsOtp } from '../../common/fast2sms.util';
import {
  OPENWA_REMOTE_SENTINEL,
  sendOpenWaOtp,
  verifyOpenWaOtp,
} from '../../common/openwa-otp.util';
import { loadConfig } from '../../config/env';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly dbService: DatabaseService,
    private readonly jwtService: JwtService,
  ) {}

  normalizeIndianPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      return `+91${digits}`;
    }
    if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
      return `+${digits}`;
    }
    throw new BadRequestException('Invalid Indian mobile number');
  }

  private hashOtp(otp: string, salt: string): string {
    return crypto
      .createHmac('sha256', salt)
      .update(otp)
      .digest('hex');
  }

  private generateReferralCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'RIDS';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    return code;
  }

  async sendOtp(rawPhone: string): Promise<{
    challengeId: string;
    phone: string;
    expiresInSeconds: number;
    resendAfterSeconds: number;
    provider: string;
    sandboxOtp?: string;
  }> {
    const phone = this.normalizeIndianPhone(rawPhone);
    const config = loadConfig();

    const latest = this.dbService.db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE phone = ? AND consumed = 0
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(phone) as { created_at: string } | undefined;

    if (latest) {
      const elapsedSec = Math.floor(
        (Date.now() - new Date(latest.created_at).getTime()) / 1000,
      );
      if (elapsedSec < config.otpResendCooldownSeconds) {
        const wait = config.otpResendCooldownSeconds - elapsedSec;
        throw new HttpException(
          `Please wait ${wait}s before requesting another OTP`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const provider = config.customerOtpProvider;
    const isRemoteOpenWa = provider === 'openwa';
    const otp = isRemoteOpenWa
      ? ''
      : crypto.randomInt(100000, 1000000).toString();
    const salt = isRemoteOpenWa
      ? OPENWA_REMOTE_SENTINEL
      : crypto.randomBytes(16).toString('hex');
    const otpHash = isRemoteOpenWa
      ? OPENWA_REMOTE_SENTINEL
      : this.hashOtp(otp, salt);
    const challengeId = uuidv4();
    const now = new Date();
    let expiresAt = new Date(
      now.getTime() + config.otpTtlSeconds * 1000,
    ).toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO otp_challenges (id, phone, otp_hash, salt, attempts, max_attempts, expires_at, consumed, created_at)
         VALUES (?, ?, ?, ?, 0, 5, ?, 0, ?)`,
      )
      .run(challengeId, phone, otpHash, salt, expiresAt, now.toISOString());

    let effectiveTtlSeconds = config.otpTtlSeconds;
    try {
      if (isRemoteOpenWa) {
        const sent = await sendOpenWaOtp({
          baseUrl: config.openwaBaseUrl,
          apiKey: config.openwaApiKey,
          appSlug: config.openwaAppSlug,
          phone,
          appLabel: 'CUSTOMER',
          logger: this.logger,
        });
        if (sent.expiresIn && sent.expiresIn > 0) {
          effectiveTtlSeconds = sent.expiresIn;
          expiresAt = new Date(
            now.getTime() + effectiveTtlSeconds * 1000,
          ).toISOString();
          this.dbService.db
            .prepare('UPDATE otp_challenges SET expires_at = ? WHERE id = ?')
            .run(expiresAt, challengeId);
        }
      } else {
        await this.dispatchOtpViaProvider(phone, otp, config);
      }
    } catch (err) {
      // Allow immediate retry if upstream SMS/WhatsApp gateway fails
      this.dbService.db
        .prepare('DELETE FROM otp_challenges WHERE id = ?')
        .run(challengeId);
      throw err;
    }

    const response: {
      challengeId: string;
      phone: string;
      expiresInSeconds: number;
      resendAfterSeconds: number;
      provider: string;
      sandboxOtp?: string;
    } = {
      challengeId,
      phone,
      expiresInSeconds: effectiveTtlSeconds,
      resendAfterSeconds: config.otpResendCooldownSeconds,
      provider,
    };

    if (
      config.nodeEnv !== 'production' &&
      provider === 'sandbox' &&
      config.otpExposeInSandbox
    ) {
      response.sandboxOtp = otp;
    }

    return response;
  }

  private async dispatchOtpViaProvider(
    phone: string,
    otp: string,
    config: ReturnType<typeof loadConfig>,
  ): Promise<void> {
    const provider = config.customerOtpProvider;

    if (provider === 'fast2sms') {
      return dispatchFast2SmsOtp({
        apiKey: config.fast2smsApiKey,
        route: config.fast2smsRoute,
        senderId: config.fast2smsSenderId,
        templateId: config.fast2smsTemplateId,
        phone,
        otp,
        ttlSeconds: config.otpTtlSeconds,
        appLabel: 'CUSTOMER',
        logger: this.logger,
      });
    }

    if (provider === 'msg91') {
      if (!config.msg91AuthKey || !config.msg91TemplateId) {
        throw new BadRequestException(
          'MSG91 credentials are not configured on the backend',
        );
      }
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authkey: config.msg91AuthKey,
        },
        body: JSON.stringify({
          template_id: config.msg91TemplateId,
          mobile: phone.replace('+', ''),
          otp,
        }),
      });
      if (!res.ok) {
        throw new HttpException(
          'Failed to dispatch OTP via MSG91',
          HttpStatus.BAD_GATEWAY,
        );
      }
      return;
    }

    if (provider === 'twilio') {
      if (!config.twilioAccountSid || !config.twilioAuthToken) {
        throw new BadRequestException(
          'Twilio credentials are not configured on the backend',
        );
      }
      const auth = Buffer.from(
        `${config.twilioAccountSid}:${config.twilioAuthToken}`,
      ).toString('base64');
      const body = new URLSearchParams({
        To: phone,
        Body: `Your RIDS verification code is ${otp}. Valid for ${Math.ceil(config.otpTtlSeconds / 60)} minutes.`,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${config.twilioAccountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
        },
      );
      if (!res.ok) {
        throw new HttpException(
          'Failed to dispatch OTP via Twilio',
          HttpStatus.BAD_GATEWAY,
        );
      }
      return;
    }

    // Sandbox / development adapter: logged on server only (never hardcoded)
    this.logger.log(`[OTP SANDBOX] Phone ${phone} -> OTP generated: ${otp}`);
  }

  async verifyOtp(
    rawPhone: string,
    otp: string,
    challengeId: string,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    isNewUser: boolean;
    user: Record<string, unknown>;
  }> {
    const phone = this.normalizeIndianPhone(rawPhone);
    const challenge = this.dbService.db
      .prepare(
        `SELECT id, phone, otp_hash, salt, attempts, max_attempts, expires_at, consumed
         FROM otp_challenges WHERE id = ? AND phone = ?`,
      )
      .get(challengeId, phone) as
      | {
          id: string;
          phone: string;
          otp_hash: string;
          salt: string;
          attempts: number;
          max_attempts: number;
          expires_at: string;
          consumed: number;
        }
      | undefined;

    if (!challenge) {
      throw new BadRequestException('OTP challenge not found');
    }
    if (challenge.consumed === 1) {
      throw new BadRequestException('OTP has already been used');
    }
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      throw new BadRequestException('OTP has expired. Please request a new one.');
    }
    if (challenge.attempts >= challenge.max_attempts) {
      throw new BadRequestException(
        'Maximum OTP attempts exceeded. Please request a new OTP.',
      );
    }

    if (challenge.otp_hash === OPENWA_REMOTE_SENTINEL) {
      const config = loadConfig();
      const check = await verifyOpenWaOtp({
        baseUrl: config.openwaBaseUrl,
        apiKey: config.openwaApiKey,
        appSlug: config.openwaAppSlug,
        phone,
        otp,
        appLabel: 'CUSTOMER',
        logger: this.logger,
      });
      if (!check.ok) {
        this.dbService.db
          .prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?')
          .run(challenge.id);
        if (check.rateLimited) {
          throw new HttpException(
            check.error || 'Too many invalid OTP attempts.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        throw new UnauthorizedException(check.error || 'Invalid OTP code');
      }
    } else {
      const candidateHash = this.hashOtp(otp, challenge.salt);
      const matches = crypto.timingSafeEqual(
        Buffer.from(candidateHash, 'hex'),
        Buffer.from(challenge.otp_hash, 'hex'),
      );

      if (!matches) {
        this.dbService.db
          .prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?')
          .run(challenge.id);
        throw new UnauthorizedException('Invalid OTP code');
      }
    }

    this.dbService.db
      .prepare('UPDATE otp_challenges SET consumed = 1 WHERE id = ?')
      .run(challenge.id);

    let user = this.dbService.db
      .prepare('SELECT * FROM users WHERE phone = ?')
      .get(phone) as Record<string, unknown> | undefined;

    let isNewUser = false;
    const now = new Date().toISOString();

    if (!user) {
      isNewUser = true;
      const userId = uuidv4();
      const referralCode = this.generateReferralCode();
      this.dbService.db
        .prepare(
          `INSERT INTO users (id, phone, referral_code, language, is_profile_complete, created_at, updated_at)
           VALUES (?, ?, ?, 'en', 0, ?, ?)`,
        )
        .run(userId, phone, referralCode, now, now);
      user = this.dbService.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as Record<string, unknown>;
    }

    const tokens = await this.issueSessionTokens(
      user.id as string,
      phone,
    );

    return {
      ...tokens,
      isNewUser: isNewUser || user.is_profile_complete === 0,
      user: this.formatUser(user),
    };
  }

  private async issueSessionTokens(
    userId: string,
    phone: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const config = loadConfig();
    const sessionId = uuidv4();
    const refreshToken = crypto.randomBytes(48).toString('hex');
    const refreshHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + 30 * 24 * 60 * 60 * 1000,
    ).toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO sessions (id, user_id, refresh_token_hash, revoked, expires_at, created_at)
         VALUES (?, ?, ?, 0, ?, ?)`,
      )
      .run(sessionId, userId, refreshHash, expiresAt, now.toISOString());

    const accessToken = await this.jwtService.signAsync(
      { sub: userId, sid: sessionId, phone, type: 'access' },
      {
        secret: config.jwtSecret,
        expiresIn: config.jwtAccessExpiresIn,
      },
    );

    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const refreshHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const session = this.dbService.db
      .prepare(
        `SELECT s.id, s.user_id, s.revoked, s.expires_at, u.phone
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.refresh_token_hash = ?`,
      )
      .get(refreshHash) as
      | {
          id: string;
          user_id: string;
          revoked: number;
          expires_at: string;
          phone: string;
        }
      | undefined;

    if (
      !session ||
      session.revoked === 1 ||
      new Date(session.expires_at).getTime() < Date.now()
    ) {
      throw new UnauthorizedException('Refresh token invalid or expired');
    }

    this.dbService.db
      .prepare('UPDATE sessions SET revoked = 1 WHERE id = ?')
      .run(session.id);

    return this.issueSessionTokens(session.user_id, session.phone);
  }

  logout(sessionId: string): { loggedOut: boolean } {
    this.dbService.db
      .prepare('UPDATE sessions SET revoked = 1 WHERE id = ?')
      .run(sessionId);
    return { loggedOut: true };
  }

  formatUser(row: Record<string, unknown>): Record<string, unknown> {
    return {
      id: row.id,
      phone: row.phone,
      fullName: row.full_name ?? null,
      email: row.email ?? null,
      photoUrl: row.photo_url ?? null,
      termsAccepted: row.terms_accepted === 1,
      language: row.language ?? 'en',
      referralCode: row.referral_code,
      isProfileComplete: row.is_profile_complete === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
