import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { loadConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { AdminUserActionDto } from '../dto/user-platform.dto';
import { UserRateLimiterService } from '../security/user-rate-limiter.service';
import { UserManagementService } from '../services/user-management.service';
import { UserSecurityService } from '../services/user-security.service';

@Injectable()
export class UserPlatformAdminGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @Optional() private readonly dbService?: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing admin bearer token.');
    }

    const token = authHeader.slice(7).trim();
    const config = loadConfig();

    let payload: {
      sub: string;
      sid?: string;
      role?: string;
      permissions?: string[];
      type?: string;
      scope?: string;
    };
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: config.jwtSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid admin access token.');
    }

    if (payload.type !== 'access' || payload.scope !== 'ADMIN') {
      throw new ForbiddenException('Admin scope required.');
    }

    if (this.dbService && payload.sid) {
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
        throw new UnauthorizedException('Admin session revoked or expired.');
      }
    }

    req.adminUser = {
      adminId: payload.sub,
      role: payload.role ?? 'SUPER_ADMIN',
      permissions: payload.permissions ?? ['*'],
    };
    return true;
  }
}

@Controller('admin/security')
@UseGuards(UserPlatformAdminGuard)
export class UserAdminSecurityController {
  constructor(
    private readonly securityService: UserSecurityService,
    private readonly userService: UserManagementService,
    private readonly rateLimiter: UserRateLimiterService,
  ) {}

  @Get('events')
  getSecurityEvents(@Query('limit') limitStr?: string) {
    const limit = limitStr ? parseInt(limitStr, 10) || 50 : 50;
    return this.securityService.getSecurityEvents(limit);
  }

  @Get('blocked-users')
  async getBlockedUsers(@Query('limit') limitStr?: string) {
    const limit = limitStr ? parseInt(limitStr, 10) || 50 : 50;
    const blocked = await this.securityService.getBlockedUsers(limit);
    return { blockedUsers: blocked, total: blocked.length };
  }

  @Get('dashboard')
  async getUserSecurityDashboard() {
    const metrics = await this.userService.getAdminDashboardMetrics();
    return {
      ...metrics,
      currentInFlightRequests: this.rateLimiter.getInFlightCount(),
    };
  }
}

@Controller('admin/users')
@UseGuards(UserPlatformAdminGuard)
export class UserAdminStandaloneUsersController {
  constructor(private readonly userService: UserManagementService) {}

  @Get()
  listUsers(
    @Query('search') search?: string,
    @Query('limit') limitStr?: string,
  ) {
    const limit = limitStr ? parseInt(limitStr, 10) || 50 : 50;
    return this.userService.adminListUsers(search, limit);
  }

  @Get(':id')
  getUser(@Param('id') id: string) {
    return this.userService.adminGetUserDetail(id);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  suspendUser(
    @Req() req: { adminUser: { adminId: string } },
    @Param('id') id: string,
    @Body() dto: AdminUserActionDto,
  ) {
    return this.userService.adminSuspendUser(
      id,
      req.adminUser.adminId,
      dto.reason,
      dto.durationMinutes,
    );
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restoreUser(
    @Req() req: { adminUser: { adminId: string } },
    @Param('id') id: string,
    @Body() dto: AdminUserActionDto,
  ) {
    return this.userService.adminRestoreUser(
      id,
      req.adminUser.adminId,
      dto.reason,
    );
  }
}
