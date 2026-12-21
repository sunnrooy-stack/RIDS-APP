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
import { loadConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { AdminRole } from './admin.rbac';

export const ADMIN_PERMISSIONS_KEY = 'admin_permissions';
export const RequireAdminPermissions = (...permissions: string[]) =>
  SetMetadata(ADMIN_PERMISSIONS_KEY, permissions);

export interface AuthenticatedAdmin {
  adminId: string;
  sessionId: string;
  email: string;
  fullName: string;
  role: AdminRole;
  permissions: string[];
  assignedCity: string | null;
}

@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dbService: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing admin authorization token');
    }

    const token = authHeader.slice(7).trim();
    try {
      const config = loadConfig();
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        sid: string;
        email: string;
        role: string;
        type: string;
        scope?: string;
      }>(token, { secret: config.jwtSecret });

      if (payload.type !== 'access' || payload.scope !== 'ADMIN') {
        throw new UnauthorizedException('Invalid admin token scope');
      }

      const session = this.dbService.db
        .prepare(
          'SELECT id, revoked, expires_at FROM admin_sessions WHERE id = ?',
        )
        .get(payload.sid) as
        | { id: string; revoked: number; expires_at: string }
        | undefined;

      if (
        !session ||
        session.revoked === 1 ||
        new Date(session.expires_at).getTime() < Date.now()
      ) {
        throw new UnauthorizedException('Admin session expired or revoked');
      }

      const admin = this.dbService.db
        .prepare(
          'SELECT id, email, full_name, role, permissions_json, assigned_city, is_active FROM admins WHERE id = ?',
        )
        .get(payload.sub) as
        | {
            id: string;
            email: string;
            full_name: string;
            role: AdminRole;
            permissions_json: string;
            assigned_city: string | null;
            is_active: number;
          }
        | undefined;

      if (!admin || admin.is_active !== 1) {
        throw new UnauthorizedException('Admin account disabled');
      }

      request.admin = {
        adminId: admin.id,
        sessionId: payload.sid,
        email: admin.email,
        fullName: admin.full_name,
        role: admin.role,
        permissions: JSON.parse(admin.permissions_json) as string[],
        assignedCity: admin.assigned_city,
      } satisfies AuthenticatedAdmin;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid or expired admin token');
    }
  }
}

@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      ADMIN_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const admin = request.admin as AuthenticatedAdmin | undefined;
    if (!admin) {
      throw new UnauthorizedException('Admin authentication required');
    }

    if (
      admin.role === AdminRole.SUPER_ADMIN ||
      admin.permissions.includes('*')
    ) {
      return true;
    }

    const hasAll = required.every((perm) => admin.permissions.includes(perm));
    if (!hasAll) {
      throw new ForbiddenException(
        `Insufficient permissions (${required.join(', ')}) for role ${admin.role}`,
      );
    }
    return true;
  }
}
