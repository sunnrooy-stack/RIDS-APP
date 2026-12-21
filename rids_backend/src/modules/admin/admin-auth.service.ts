import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { loadConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import {
  AdminRole,
  generateTotpSecret,
  hashPassword,
  verifyPassword,
  verifyTotpCode,
} from './admin.rbac';

@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(
    private readonly dbService: DatabaseService,
    private readonly jwtService: JwtService,
  ) {}

  async login(
    emailRaw: string,
    password: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const email = emailRaw.trim().toLowerCase();
    const admin = this.dbService.db
      .prepare('SELECT * FROM admins WHERE email = ?')
      .get(email) as Record<string, unknown> | undefined;

    if (!admin) {
      this.recordLoginAttempt(null, email, ipAddress, userAgent, 'FAILED', 'Unknown email');
      throw new UnauthorizedException('Invalid admin credentials');
    }

    if (admin.is_active !== 1) {
      this.recordLoginAttempt(
        admin.id as string,
        email,
        ipAddress,
        userAgent,
        'BLOCKED',
        'Account disabled',
      );
      throw new ForbiddenException('Admin account is disabled');
    }

    if (
      admin.locked_until &&
      new Date(admin.locked_until as string).getTime() > Date.now()
    ) {
      this.recordLoginAttempt(
        admin.id as string,
        email,
        ipAddress,
        userAgent,
        'LOCKED',
        'Too many failed attempts',
      );
      throw new ForbiddenException(
        'Account temporarily locked due to repeated failed attempts. Try again later.',
      );
    }

    const ok = verifyPassword(password, admin.password_hash as string);
    if (!ok) {
      const attempts = Number(admin.failed_attempts ?? 0) + 1;
      const lockedUntil =
        attempts >= 5
          ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
          : null;
      this.dbService.db
        .prepare(
          'UPDATE admins SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?',
        )
        .run(attempts, lockedUntil, new Date().toISOString(), admin.id as string);
      this.recordLoginAttempt(
        admin.id as string,
        email,
        ipAddress,
        userAgent,
        'FAILED',
        'Wrong password',
      );
      throw new UnauthorizedException('Invalid admin credentials');
    }

    this.dbService.db
      .prepare(
        'UPDATE admins SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?',
      )
      .run(new Date().toISOString(), admin.id as string);

    if (admin.mfa_enabled === 1 && admin.mfa_secret) {
      const config = loadConfig();
      const mfaToken = await this.jwtService.signAsync(
        { sub: admin.id, email, type: 'mfa_challenge', scope: 'ADMIN' },
        { secret: config.jwtSecret, expiresIn: '5m' },
      );
      return {
        mfaRequired: true,
        mfaToken,
      };
    }

    this.recordLoginAttempt(
      admin.id as string,
      email,
      ipAddress,
      userAgent,
      'SUCCESS',
      'Password login',
    );
    return this.issueAdminTokens(admin, ipAddress, userAgent);
  }

  async verifyMfa(
    mfaToken: string,
    code: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const config = loadConfig();
    let payload: { sub: string; email: string; type: string; scope?: string };
    try {
      payload = await this.jwtService.verifyAsync(mfaToken, {
        secret: config.jwtSecret,
      });
    } catch {
      throw new UnauthorizedException('MFA challenge expired or invalid');
    }

    if (payload.type !== 'mfa_challenge' || payload.scope !== 'ADMIN') {
      throw new UnauthorizedException('Invalid MFA token');
    }

    const admin = this.dbService.db
      .prepare('SELECT * FROM admins WHERE id = ?')
      .get(payload.sub) as Record<string, unknown> | undefined;
    if (!admin || !admin.mfa_secret) {
      throw new UnauthorizedException('MFA not configured');
    }

    if (!verifyTotpCode(admin.mfa_secret as string, code)) {
      this.recordLoginAttempt(
        admin.id as string,
        admin.email as string,
        ipAddress,
        userAgent,
        'MFA_FAILED',
        'Invalid 2FA TOTP code',
      );
      throw new UnauthorizedException('Invalid 2FA verification code');
    }

    this.recordLoginAttempt(
      admin.id as string,
      admin.email as string,
      ipAddress,
      userAgent,
      'SUCCESS',
      'MFA verified',
    );
    return this.issueAdminTokens(admin, ipAddress, userAgent);
  }

  setupMfa(adminId: string) {
    const admin = this.dbService.db
      .prepare('SELECT id, email FROM admins WHERE id = ?')
      .get(adminId) as { id: string; email: string } | undefined;
    if (!admin) throw new NotFoundException('Admin not found');

    const secret = generateTotpSecret();
    this.dbService.db
      .prepare('UPDATE admins SET mfa_secret = ?, updated_at = ? WHERE id = ?')
      .run(secret, new Date().toISOString(), adminId);

    const otpauthUri = `otpauth://totp/RIDS%20Admin:${encodeURIComponent(admin.email)}?secret=${secret}&issuer=RIDS%20Admin`;
    return { secret, otpauthUri };
  }

  enableMfa(adminId: string, code: string) {
    const admin = this.dbService.db
      .prepare('SELECT id, mfa_secret FROM admins WHERE id = ?')
      .get(adminId) as { id: string; mfa_secret: string | null } | undefined;
    if (!admin?.mfa_secret) {
      throw new BadRequestException('Run MFA setup first');
    }
    if (!verifyTotpCode(admin.mfa_secret, code)) {
      throw new BadRequestException('Invalid TOTP code');
    }
    this.dbService.db
      .prepare('UPDATE admins SET mfa_enabled = 1, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), adminId);
    return { mfaEnabled: true };
  }

  private async issueAdminTokens(
    admin: Record<string, unknown>,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const config = loadConfig();
    const sessionId = uuidv4();
    const refreshToken = crypto.randomBytes(48).toString('hex');
    const refreshHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + 14 * 24 * 60 * 60 * 1000,
    ).toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO admin_sessions (id, admin_id, refresh_token_hash, ip_address, user_agent, revoked, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        sessionId,
        admin.id as string,
        refreshHash,
        ipAddress ?? 'unknown',
        userAgent ?? 'unknown',
        expiresAt,
        now.toISOString(),
      );

    const accessToken = await this.jwtService.signAsync(
      {
        sub: admin.id,
        sid: sessionId,
        email: admin.email,
        role: admin.role,
        type: 'access',
        scope: 'ADMIN',
      },
      { secret: config.jwtSecret, expiresIn: '12h' },
    );

    return {
      mfaRequired: false,
      accessToken,
      refreshToken,
      admin: {
        id: admin.id,
        email: admin.email,
        fullName: admin.full_name,
        role: admin.role as AdminRole,
        permissions: JSON.parse(admin.permissions_json as string) as string[],
        assignedCity: admin.assigned_city ?? null,
        mfaEnabled: admin.mfa_enabled === 1,
      },
    };
  }

  async refresh(refreshToken: string, ipAddress?: string, userAgent?: string) {
    const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const session = this.dbService.db
      .prepare(
        `SELECT s.id, s.admin_id, s.revoked, s.expires_at, a.*
         FROM admin_sessions s JOIN admins a ON a.id = s.admin_id
         WHERE s.refresh_token_hash = ?`,
      )
      .get(hash) as Record<string, unknown> | undefined;

    if (
      !session ||
      session.revoked === 1 ||
      new Date(session.expires_at as string).getTime() < Date.now()
    ) {
      throw new UnauthorizedException('Admin refresh token expired');
    }

    this.dbService.db
      .prepare('UPDATE admin_sessions SET revoked = 1 WHERE id = ?')
      .run(session.id as string);

    return this.issueAdminTokens(session, ipAddress, userAgent);
  }

  logout(sessionId: string) {
    this.dbService.db
      .prepare('UPDATE admin_sessions SET revoked = 1 WHERE id = ?')
      .run(sessionId);
    return { loggedOut: true };
  }

  requestPasswordReset(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    const admin = this.dbService.db
      .prepare('SELECT id FROM admins WHERE email = ?')
      .get(email) as { id: string } | undefined;

    if (!admin) {
      return {
        requested: true,
        message: 'If the admin account exists, a reset token has been generated.',
      };
    }

    const token = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO admin_password_resets (id, admin_id, token_hash, expires_at, used, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
      )
      .run(uuidv4(), admin.id, tokenHash, expiresAt, new Date().toISOString());

    this.logger.log(`[ADMIN RESET] Email ${email} reset token: ${token}`);
    const config = loadConfig();
    return {
      requested: true,
      message: 'If the admin account exists, a reset token has been generated.',
      ...(config.nodeEnv !== 'production' ? { sandboxResetToken: token } : {}),
    };
  }

  resetPassword(token: string, newPassword: string) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const row = this.dbService.db
      .prepare(
        'SELECT id, admin_id, expires_at, used FROM admin_password_resets WHERE token_hash = ?',
      )
      .get(tokenHash) as
      | { id: string; admin_id: string; expires_at: string; used: number }
      | undefined;

    if (!row || row.used === 1 || new Date(row.expires_at).getTime() < Date.now()) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const passwordHash = hashPassword(newPassword);
    const now = new Date().toISOString();
    this.dbService.db
      .prepare('UPDATE admins SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?')
      .run(passwordHash, now, row.admin_id);
    this.dbService.db
      .prepare('UPDATE admin_password_resets SET used = 1 WHERE id = ?')
      .run(row.id);
    this.dbService.db
      .prepare('UPDATE admin_sessions SET revoked = 1 WHERE admin_id = ?')
      .run(row.admin_id);

    return { reset: true };
  }

  getSessions(adminId: string) {
    const rows = this.dbService.db
      .prepare(
        `SELECT id, ip_address, user_agent, revoked, expires_at, created_at
         FROM admin_sessions WHERE admin_id = ? ORDER BY created_at DESC LIMIT 30`,
      )
      .all(adminId) as Array<Record<string, unknown>>;
    return {
      sessions: rows.map((r) => ({
        id: r.id,
        ipAddress: r.ip_address,
        userAgent: r.user_agent,
        revoked: r.revoked === 1,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      })),
    };
  }

  revokeSession(adminId: string, sessionId: string) {
    const res = this.dbService.db
      .prepare(
        'UPDATE admin_sessions SET revoked = 1 WHERE id = ? AND admin_id = ?',
      )
      .run(sessionId, adminId);
    return { revoked: Number(res.changes) > 0 };
  }

  getLoginHistory(adminId?: string) {
    const rows = (adminId
      ? this.dbService.db
          .prepare(
            'SELECT * FROM admin_login_history WHERE admin_id = ? ORDER BY created_at DESC LIMIT 50',
          )
          .all(adminId)
      : this.dbService.db
          .prepare(
            'SELECT * FROM admin_login_history ORDER BY created_at DESC LIMIT 100',
          )
          .all()) as Array<Record<string, unknown>>;

    return {
      history: rows.map((r) => ({
        id: r.id,
        adminId: r.admin_id,
        email: r.email,
        ipAddress: r.ip_address,
        userAgent: r.user_agent,
        status: r.status,
        reason: r.reason,
        createdAt: r.created_at,
      })),
    };
  }

  private recordLoginAttempt(
    adminId: string | null,
    email: string,
    ipAddress: string | undefined,
    userAgent: string | undefined,
    status: string,
    reason: string,
  ): void {
    this.dbService.db
      .prepare(
        `INSERT INTO admin_login_history (id, admin_id, email, ip_address, user_agent, status, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        adminId,
        email,
        ipAddress ?? 'unknown',
        userAgent ?? 'unknown',
        status,
        reason,
        new Date().toISOString(),
      );
  }
}
