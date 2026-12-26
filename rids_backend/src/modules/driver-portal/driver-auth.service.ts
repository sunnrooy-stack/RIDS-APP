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
import { AuthService } from '../auth/auth.service';
import { VehicleCategory } from '../../common/enums';

@Injectable()
export class DriverAuthService {
  private readonly logger = new Logger(DriverAuthService.name);

  constructor(
    private readonly dbService: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  private hashOtp(otp: string, salt: string): string {
    return crypto.createHmac('sha256', salt).update(otp).digest('hex');
  }

  async sendOtp(rawPhone: string) {
    const phone = this.authService.normalizeIndianPhone(rawPhone);
    const config = loadConfig();

    const latest = this.dbService.db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE phone = ? AND consumed = 0
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(`DRV:${phone}`) as { created_at: string } | undefined;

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

    const provider = config.driverOtpProvider;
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
      .run(
        challengeId,
        `DRV:${phone}`,
        otpHash,
        salt,
        expiresAt,
        now.toISOString(),
      );

    let effectiveTtlSeconds = config.otpTtlSeconds;
    if (provider === 'openwa') {
      try {
        const sent = await sendOpenWaOtp({
          baseUrl: config.driverOpenwaBaseUrl,
          apiKey: config.driverOpenwaApiKey,
          appSlug: config.driverOpenwaAppSlug,
          phone,
          appLabel: 'CAPTAIN',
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
      } catch (err) {
        this.dbService.db
          .prepare('DELETE FROM otp_challenges WHERE id = ?')
          .run(challengeId);
        throw err;
      }
    } else if (provider === 'fast2sms') {
      try {
        await dispatchFast2SmsOtp({
          apiKey: config.driverFast2smsApiKey,
          route: config.driverFast2smsRoute,
          senderId: config.driverFast2smsSenderId,
          templateId: config.driverFast2smsTemplateId,
          phone,
          otp,
          ttlSeconds: config.otpTtlSeconds,
          appLabel: 'CAPTAIN',
          logger: this.logger,
        });
      } catch (err) {
        this.dbService.db
          .prepare('DELETE FROM otp_challenges WHERE id = ?')
          .run(challengeId);
        throw err;
      }
    } else {
      this.logger.log(
        `[DRIVER OTP ${provider.toUpperCase()}] Phone ${phone} -> OTP: ${otp}`,
      );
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

  async verifyOtp(rawPhone: string, otp: string, challengeId: string) {
    const phone = this.authService.normalizeIndianPhone(rawPhone);
    const challenge = this.dbService.db
      .prepare(
        `SELECT id, otp_hash, salt, attempts, max_attempts, expires_at, consumed
         FROM otp_challenges WHERE id = ? AND phone = ?`,
      )
      .get(challengeId, `DRV:${phone}`) as
      | {
          id: string;
          otp_hash: string;
          salt: string;
          attempts: number;
          max_attempts: number;
          expires_at: string;
          consumed: number;
        }
      | undefined;

    if (!challenge) throw new BadRequestException('OTP challenge not found');
    if (challenge.consumed === 1) {
      throw new BadRequestException('OTP has already been used');
    }
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      throw new BadRequestException('OTP expired. Request a new one.');
    }
    if (challenge.attempts >= challenge.max_attempts) {
      throw new BadRequestException('Maximum OTP attempts exceeded.');
    }

    if (challenge.otp_hash === OPENWA_REMOTE_SENTINEL) {
      const config = loadConfig();
      const check = await verifyOpenWaOtp({
        baseUrl: config.driverOpenwaBaseUrl,
        apiKey: config.driverOpenwaApiKey,
        appSlug: config.driverOpenwaAppSlug,
        phone,
        otp,
        appLabel: 'CAPTAIN',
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

    let driver = this.dbService.db
      .prepare('SELECT * FROM drivers WHERE phone = ?')
      .get(phone) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    let isNewDriver = false;
    if (!driver) {
      isNewDriver = true;
      const driverId = `drv-${uuidv4()}`;
      this.dbService.db
        .prepare(
          `INSERT INTO drivers (
            id, full_name, phone, rating, rating_count, vehicle_category,
            vehicle_model, vehicle_color, registration_number,
            is_online, is_available, location_sharing_enabled, verified,
            verification_status, is_profile_complete, created_at, updated_at
          ) VALUES (?, ?, ?, 5.0, 0, ?, '', '', '', 0, 0, 0, 0, 'PENDING', 0, ?, ?)`,
        )
        .run(driverId, 'RIDS Captain', phone, VehicleCategory.BIKE, now, now);

      this.dbService.db
        .prepare(
          `INSERT INTO driver_auto_accept_prefs (driver_id, enabled, updated_at)
           VALUES (?, 0, ?)`,
        )
        .run(driverId, now);

      driver = this.dbService.db
        .prepare('SELECT * FROM drivers WHERE id = ?')
        .get(driverId) as Record<string, unknown>;
    }

    const tokens = await this.issueDriverTokens(driver.id as string, phone);

    return {
      ...tokens,
      isNewDriver: isNewDriver || driver.is_profile_complete === 0,
      driverId: driver.id,
      verificationStatus: driver.verification_status,
      isProfileComplete: driver.is_profile_complete === 1,
    };
  }

  private async issueDriverTokens(driverId: string, phone: string) {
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
        `INSERT INTO driver_sessions (id, driver_id, refresh_token_hash, revoked, expires_at, created_at)
         VALUES (?, ?, ?, 0, ?, ?)`,
      )
      .run(sessionId, driverId, refreshHash, expiresAt, now.toISOString());

    const accessToken = await this.jwtService.signAsync(
      { sub: driverId, sid: sessionId, phone, type: 'access', role: 'DRIVER' },
      { secret: config.jwtSecret, expiresIn: config.jwtAccessExpiresIn },
    );

    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string) {
    const refreshHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');
    const session = this.dbService.db
      .prepare(
        `SELECT s.id, s.driver_id, s.revoked, s.expires_at, d.phone
         FROM driver_sessions s JOIN drivers d ON d.id = s.driver_id
         WHERE s.refresh_token_hash = ?`,
      )
      .get(refreshHash) as
      | {
          id: string;
          driver_id: string;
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
      throw new UnauthorizedException('Driver refresh token invalid or expired');
    }

    this.dbService.db
      .prepare('UPDATE driver_sessions SET revoked = 1 WHERE id = ?')
      .run(session.id);

    return this.issueDriverTokens(session.driver_id, session.phone);
  }

  logout(sessionId: string) {
    this.dbService.db
      .prepare('UPDATE driver_sessions SET revoked = 1 WHERE id = ?')
      .run(sessionId);
    return { loggedOut: true };
  }
}
