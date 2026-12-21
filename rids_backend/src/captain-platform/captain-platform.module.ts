import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { RedisClusterService } from './cache/redis-cluster.service';
import { CaptainPlatformAuthController } from './controllers/captain-auth.controller';
import { CaptainPlatformController } from './controllers/captain-platform.controller';
import { CrossDbBridgeController } from './controllers/cross-db-bridge.controller';
import { PrivacyController } from './controllers/privacy.controller';
import { CaptainMongoModule } from './database/captain-mongo.module';
import {
  CaptainMetricsController,
  TelemetryObservabilityMiddleware,
  TelemetryService,
} from './observability/telemetry.service';
import {
  ApiHardeningMiddleware,
  NoSqlSanitizationPipe,
  SecureErrorFilter,
} from './security/api-hardening';
import {
  CaptainZeroTrustGuard,
  CrossDbBridgeGuard,
} from './security/captain-zero-trust.guard';
import { CaptainDocumentStorageService } from './security/document-storage.service';
import { KmsEnvelopeService } from './security/kms-envelope.service';
import { SecurityMonitoringService } from './security/security-monitoring.service';
import { CaptainFinanceService } from './services/captain-finance.service';
import { CaptainFleetService } from './services/captain-fleet.service';
import { CaptainIdentityAuthService } from './services/captain-identity.service';
import { DispatchEngineService } from './services/dispatch-engine.service';
import { GpsIngestionService } from './services/gps-ingestion.service';
import { CaptainGpsGateway } from './services/gps.gateway';
import { PrivacyManagementService } from './services/privacy-management.service';
import { KafkaEventBusService } from './streaming/kafka-event-bus.service';

@Module({
  imports: [JwtModule.register({}), CaptainMongoModule],
  controllers: [
    CaptainMetricsController,
    CaptainPlatformAuthController,
    CaptainPlatformController,
    PrivacyController,
    CrossDbBridgeController,
  ],
  providers: [
    TelemetryService,
    RedisClusterService,
    KafkaEventBusService,
    KmsEnvelopeService,
    CaptainDocumentStorageService,
    CaptainZeroTrustGuard,
    CrossDbBridgeGuard,
    NoSqlSanitizationPipe,
    SecureErrorFilter,
    SecurityMonitoringService,
    CaptainIdentityAuthService,
    CaptainFleetService,
    GpsIngestionService,
    CaptainGpsGateway,
    DispatchEngineService,
    CaptainFinanceService,
    PrivacyManagementService,
  ],
  exports: [
    TelemetryService,
    RedisClusterService,
    KafkaEventBusService,
    KmsEnvelopeService,
    SecurityMonitoringService,
    CaptainIdentityAuthService,
    CaptainFleetService,
    GpsIngestionService,
    DispatchEngineService,
    CaptainFinanceService,
    PrivacyManagementService,
  ],
})
export class CaptainPlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TelemetryObservabilityMiddleware, ApiHardeningMiddleware)
      .forRoutes('captain-platform/*');
  }
}
