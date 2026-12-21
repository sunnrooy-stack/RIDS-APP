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
import * as crypto from 'node:crypto';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';

export type CaptainDbRole =
  | 'CAPTAIN'
  | 'CUSTOMER'
  | 'CUSTOMER_SUPPORT'
  | 'OPERATIONS'
  | 'FINANCE'
  | 'ADMIN'
  | 'CAPTAIN_SUPPORT'
  | 'CAPTAIN_COMPLIANCE'
  | 'CAPTAIN_FINANCE'
  | 'PLATFORM_SYNC'
  | 'SUPER_ADMIN';

export interface CaptainAuthContext {
  actorUuid: string;
  roles: CaptainDbRole[];
  scope: string;
  sessionId?: string;
  mfaVerified?: boolean;
  assignedTicketUuids?: string[];
}

export const ROLES_KEY = 'captain_platform_roles';
export const CaptainRoles = (...roles: CaptainDbRole[]) =>
  SetMetadata(ROLES_KEY, roles);

export const ALLOW_CUSTOMER_TRIP_PIN_KEY = 'allow_customer_trip_pin';
export const AllowCustomerTripPin = () =>
  SetMetadata(ALLOW_CUSTOMER_TRIP_PIN_KEY, true);

export const REQUIRE_ADMIN_MFA_KEY = 'require_admin_mfa';
export const RequireAdminMfa = () => SetMetadata(REQUIRE_ADMIN_MFA_KEY, true);

@Injectable()
export class CaptainZeroTrustGuard implements CanActivate {
  private readonly cfg = loadCaptainPlatformConfig();

  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly redis: RedisClusterService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string = req.headers?.authorization ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Captain Platform Bearer token required.');
    }
    const token = authHeader.slice(7).trim();
    let payload: Record<string, unknown>;
    try {
      payload = this.jwtService.verify(token, { secret: this.cfg.jwtSecret });
    } catch {
      throw new UnauthorizedException('Invalid or expired token.');
    }

    const sessionId = payload.sessionId ? String(payload.sessionId) : undefined;
    if (sessionId) {
      const revoked = await this.redis.get(`revoked_session:${sessionId}`);
      if (revoked) throw new UnauthorizedException('Session has been revoked.');
    }

    const scope = String(payload.scope ?? '');
    const allowCustomerPin =
      this.reflector.getAllAndOverride<boolean>(ALLOW_CUSTOMER_TRIP_PIN_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    if ((scope === 'CUSTOMER' || scope === 'CUSTOMER_APP') && !allowCustomerPin) {
      throw new ForbiddenException(
        'ISOLATION POLICY: Customer App cannot access rids_captain_db driver records.',
      );
    }

    if (scope === 'UNRELATED_SERVICE') {
      throw new ForbiddenException(
        'ISOLATION POLICY: Unrelated service denied direct access to rids_captain_db.',
      );
    }

    if (
      scope !== 'CAPTAIN_DB' &&
      scope !== 'CAPTAIN_ADMIN' &&
      !(allowCustomerPin && (scope === 'CUSTOMER' || scope === 'CUSTOMER_APP'))
    ) {
      throw new ForbiddenException('Invalid token scope for rids_captain_db.');
    }

    const roles = (Array.isArray(payload.roles)
      ? payload.roles
      : [payload.role ?? 'CAPTAIN']) as CaptainDbRole[];

    const authCtx: CaptainAuthContext = {
      actorUuid: String(payload.sub ?? payload.actorUuid ?? ''),
      roles,
      scope,
      sessionId,
      mfaVerified: Boolean(payload.mfaVerified),
      assignedTicketUuids: Array.isArray(payload.assignedTicketUuids)
        ? (payload.assignedTicketUuids as string[])
        : undefined,
    };

    const requireAdminMfa =
      this.reflector.getAllAndOverride<boolean>(REQUIRE_ADMIN_MFA_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const isPrivilegedAdmin =
      roles.includes('ADMIN') ||
      roles.includes('SUPER_ADMIN') ||
      roles.includes('CAPTAIN_FINANCE') ||
      roles.includes('CAPTAIN_COMPLIANCE');

    if (requireAdminMfa && isPrivilegedAdmin && !authCtx.mfaVerified) {
      throw new ForbiddenException(
        'ZERO-TRUST MFA REQUIRED: Privileged administrator action requires verified MFA session.',
      );
    }

    const requiredRoles =
      this.reflector.getAllAndOverride<CaptainDbRole[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (requiredRoles.length > 0) {
      const hasRole =
        (roles.includes('SUPER_ADMIN') && authCtx.mfaVerified !== false) ||
        requiredRoles.some((r) => roles.includes(r));
      if (!hasRole) {
        throw new ForbiddenException(
          `RBAC DENIED: Required one of [${requiredRoles.join(', ')}].`,
        );
      }
    }

    const paramCaptainUuid = req.params?.captainUuid;
    if (
      paramCaptainUuid &&
      roles.length === 1 &&
      roles[0] === 'CAPTAIN' &&
      paramCaptainUuid !== authCtx.actorUuid
    ) {
      throw new ForbiddenException(
        'IDOR DENIED: Drivers may only access their own resources.',
      );
    }

    req.captainAuth = authCtx;
    return true;
  }
}

@Injectable()
export class CrossDbBridgeGuard implements CanActivate {
  private readonly cfg = loadCaptainPlatformConfig();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const serviceName = String(req.headers['x-rids-service'] ?? '');
    const signature = String(req.headers['x-rids-signature'] ?? '');
    const timestamp = String(req.headers['x-rids-timestamp'] ?? '');

    if (!serviceName || !signature || !timestamp) {
      throw new UnauthorizedException('Cross-DB bridge headers required.');
    }

    if (!['rids-core', 'rids-admin', 'rids-dispatch'].includes(serviceName)) {
      throw new ForbiddenException(`Unauthorized cross-DB service "${serviceName}".`);
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 300_000) {
      throw new UnauthorizedException('Cross-DB request timestamp expired.');
    }

    const bodyString =
      typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    const expected = crypto
      .createHmac('sha256', this.cfg.crossDbBridgeSecret)
      .update(`${serviceName}:${timestamp}:${bodyString}`)
      .digest('hex');

    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid Cross-DB HMAC signature.');
    }

    return true;
  }
}
