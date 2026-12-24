import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseService } from './database/database.service';
import {
  DriverApiGuard,
  DriverJwtAuthGuard,
  DriverJwtOrKeyGuard,
  JwtAuthGuard,
} from './common/auth.guard';
import { RealtimeGateway } from './realtime/realtime.gateway';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { CustomerController } from './modules/customer/customer.controller';
import { CustomerService } from './modules/customer/customer.service';
import { DriversController } from './modules/drivers/drivers.controller';
import { DriversService } from './modules/drivers/drivers.service';
import { DriverAuthController } from './modules/driver-portal/driver-auth.controller';
import { DriverAuthService } from './modules/driver-portal/driver-auth.service';
import { DriverPortalController } from './modules/driver-portal/driver-portal.controller';
import { DriverPortalService } from './modules/driver-portal/driver-portal.service';
import { SubscriptionsController } from './modules/subscriptions/subscriptions.controller';
import { SubscriptionsService } from './modules/subscriptions/subscriptions.service';
import { OffersController } from './modules/offers/offers.controller';
import { OffersService } from './modules/offers/offers.service';
import { TripsController } from './modules/trips/trips.controller';
import { TripsService } from './modules/trips/trips.service';
import { PaymentsController } from './modules/payments/payments.controller';
import { PaymentsService } from './modules/payments/payments.service';
import { RatingsController } from './modules/ratings/ratings.controller';
import { SafetyController } from './modules/safety/safety.controller';
import { SupportController } from './modules/support/support.controller';
import { NotificationsController } from './modules/notifications/notifications.controller';
import { NotificationsService } from './modules/notifications/notifications.service';
import { AdminController } from './modules/admin/admin.controller';
import { AdminAuthService } from './modules/admin/admin-auth.service';
import { AdminService } from './modules/admin/admin.service';
import { IndiaComplianceController } from './modules/compliance/india-compliance.controller';
import { IndiaComplianceService } from './modules/compliance/india-compliance.service';
import {
  AdminJwtGuard,
  AdminPermissionGuard,
} from './modules/admin/admin.guard';
import { CaptainPlatformModule } from './captain-platform/captain-platform.module';
import { RedisClusterService } from './captain-platform/cache/redis-cluster.service';
import {
  CaptainMetricsController,
  TelemetryObservabilityMiddleware,
  TelemetryService,
} from './captain-platform/observability/telemetry.service';
import { ApiHardeningMiddleware } from './captain-platform/security/api-hardening';
import { KmsEnvelopeService } from './captain-platform/security/kms-envelope.service';
import { HealthController } from './health.controller';
import { RemoteConfigController } from './modules/config/remote-config.controller';
import { UserPlatformModule } from './user-platform/user-platform.module';

const IS_TEST_ENV =
  process.env.NODE_ENV === 'test' && process.env.TEST_USE_LIVE_ATLAS !== 'true';
const HAS_CAPTAIN_MONGO_URI =
  !IS_TEST_ENV && Boolean((process.env.CAPTAIN_MONGODB_URI ?? '').trim());
const HAS_USER_PLATFORM_DBS =
  !IS_TEST_ENV &&
  Boolean(
    (process.env.USER_MONGODB_URI ?? '').trim() &&
      (process.env.SECURITY_MONGODB_URI ?? '').trim(),
  );

@Module({
  imports: [
    JwtModule.register({}),
    ...(HAS_CAPTAIN_MONGO_URI ? [CaptainPlatformModule] : []),
    ...(HAS_USER_PLATFORM_DBS
      ? [UserPlatformModule.register({ standaloneAdminUsers: false })]
      : []),
  ],
  controllers: [
    HealthController,
    RemoteConfigController,
    ...(!HAS_CAPTAIN_MONGO_URI ? [CaptainMetricsController] : []),
    AuthController,
    CustomerController,
    DriversController,
    DriverAuthController,
    DriverPortalController,
    SubscriptionsController,
    OffersController,
    TripsController,
    PaymentsController,
    RatingsController,
    SafetyController,
    SupportController,
    NotificationsController,
    AdminController,
    IndiaComplianceController,
  ],
  providers: [
    DatabaseService,
    JwtAuthGuard,
    DriverApiGuard,
    DriverJwtAuthGuard,
    DriverJwtOrKeyGuard,
    AdminJwtGuard,
    AdminPermissionGuard,
    RealtimeGateway,
    AuthService,
    CustomerService,
    DriversService,
    DriverAuthService,
    DriverPortalService,
    SubscriptionsService,
    OffersService,
    TripsService,
    PaymentsService,
    NotificationsService,
    AdminAuthService,
    AdminService,
    IndiaComplianceService,
    ...(!HAS_CAPTAIN_MONGO_URI
      ? [TelemetryService, RedisClusterService, KmsEnvelopeService]
      : []),
  ],
  exports: [DatabaseService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TelemetryObservabilityMiddleware, ApiHardeningMiddleware)
      .forRoutes('*');
  }
}
