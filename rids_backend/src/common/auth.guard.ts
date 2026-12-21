import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../database/database.service';
import { loadConfig } from '../config/env';
import { constantTimeEqual } from './security.util';

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  phone: string;
}

export interface AuthenticatedDriver {
  driverId: string;
  sessionId: string;
  phone: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dbService: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid authorization token');
    }

    const token = authHeader.slice(7).trim();
    try {
      const config = loadConfig();
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        sid: string;
        phone: string;
        type: string;
      }>(token, { secret: config.jwtSecret });

      if (payload.type !== 'access') {
        throw new UnauthorizedException('Invalid token type');
      }

      const session = this.dbService.db
        .prepare('SELECT id, revoked, expires_at FROM sessions WHERE id = ?')
        .get(payload.sid) as
        | { id: string; revoked: number; expires_at: string }
        | undefined;

      if (
        !session ||
        session.revoked === 1 ||
        new Date(session.expires_at).getTime() < Date.now()
      ) {
        throw new UnauthorizedException('Session expired or logged out');
      }

      request.user = {
        userId: payload.sub,
        sessionId: payload.sid,
        phone: payload.phone,
      } satisfies AuthenticatedUser;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired session token');
    }
  }
}

@Injectable()
export class DriverApiGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers['x-driver-api-key'];
    const config = loadConfig();
    if (
      typeof apiKey !== 'string' ||
      !constantTimeEqual(apiKey, config.driverApiKey)
    ) {
      throw new UnauthorizedException('Invalid driver service credentials');
    }
    return true;
  }
}

@Injectable()
export class DriverJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dbService: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid driver token');
    }

    const token = authHeader.slice(7).trim();
    try {
      const config = loadConfig();
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        sid: string;
        phone: string;
        type: string;
        role?: string;
      }>(token, { secret: config.jwtSecret });

      if (payload.type !== 'access' || payload.role !== 'DRIVER') {
        throw new UnauthorizedException('Invalid driver token role');
      }

      const session = this.dbService.db
        .prepare(
          'SELECT id, revoked, expires_at FROM driver_sessions WHERE id = ?',
        )
        .get(payload.sid) as
        | { id: string; revoked: number; expires_at: string }
        | undefined;

      if (
        !session ||
        session.revoked === 1 ||
        new Date(session.expires_at).getTime() < Date.now()
      ) {
        throw new UnauthorizedException('Driver session expired or logged out');
      }

      request.driver = {
        driverId: payload.sub,
        sessionId: payload.sid,
        phone: payload.phone,
      } satisfies AuthenticatedDriver;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired driver session token');
    }
  }
}

@Injectable()
export class DriverJwtOrKeyGuard implements CanActivate {
  constructor(
    private readonly driverJwtGuard: DriverJwtAuthGuard,
    private readonly driverApiGuard: DriverApiGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (request.headers['x-driver-api-key']) {
      return this.driverApiGuard.canActivate(context);
    }
    return this.driverJwtGuard.canActivate(context);
  }
}
