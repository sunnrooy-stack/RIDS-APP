import {
  DynamicModule,
  Injectable,
  MiddlewareConsumer,
  Module,
  NestMiddleware,
  NestModule,
} from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { NextFunction, Request, Response } from 'express';
import { RedisClusterService } from '../captain-platform/cache/redis-cluster.service';
import { TelemetryService } from '../captain-platform/observability/telemetry.service';
import { KmsEnvelopeService } from '../captain-platform/security/kms-envelope.service';
import { KafkaEventBusService } from '../captain-platform/streaming/kafka-event-bus.service';
import {
  UserAdminSecurityController,
  UserAdminStandaloneUsersController,
  UserPlatformAdminGuard,
} from './controllers/user-admin-security.controller';
import { UsersController } from './controllers/users.controller';
import { DualUserSecurityMongoModule } from './database/dual-mongo.module';
import {
  UserJwtGuard,
  UserRateLimitGuard,
} from './security/user-auth.guard';
import { UserRateLimiterService } from './security/user-rate-limiter.service';
import { UserManagementService } from './services/user-management.service';
import { UserSecurityService } from './services/user-security.service';

@Injectable()
export class UserAccessLogMiddleware implements NestMiddleware {
  constructor(
    private readonly securityService: UserSecurityService,
    private readonly kms: KmsEnvelopeService,
  ) {}

  use(req: Request, res: Response, next: NextFunction) {
    const started = Date.now();
    res.on('finish', () => {
      const authUser = (req as any).authUser as
        | { userId?: string; deviceId?: string }
        | undefined;
      this.securityService
        .recordAccessLog({
          userId: authUser?.userId,
          method: req.method,
          path: req.originalUrl || req.url,
          statusCode: res.statusCode,
          latencyMs: Date.now() - started,
          ipHash: this.kms.blindIndex(req.ip || 'unknown'),
          deviceId:
            authUser?.deviceId ||
            (req.headers['x-device-id'] as string | undefined),
        })
        .catch(() => {});
    });
    next();
  }
}

@Module({})
export class UserPlatformModule implements NestModule {
  static register(options?: {
    standaloneAdminUsers?: boolean;
  }): DynamicModule {
    const standaloneAdminUsers = options?.standaloneAdminUsers ?? false;
    return {
      module: UserPlatformModule,
      imports: [JwtModule.register({}), DualUserSecurityMongoModule],
      controllers: [
        UsersController,
        UserAdminSecurityController,
        ...(standaloneAdminUsers ? [UserAdminStandaloneUsersController] : []),
      ],
      providers: [
        RedisClusterService,
        KmsEnvelopeService,
        TelemetryService,
        KafkaEventBusService,
        UserRateLimiterService,
        UserSecurityService,
        UserManagementService,
        UserJwtGuard,
        UserRateLimitGuard,
        UserPlatformAdminGuard,
        UserAccessLogMiddleware,
      ],
      exports: [
        UserManagementService,
        UserSecurityService,
        UserRateLimiterService,
        DualUserSecurityMongoModule,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(UserAccessLogMiddleware).forRoutes('users', 'users/*');
  }
}
