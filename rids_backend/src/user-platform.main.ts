import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import compression from 'compression';
import { json } from 'express';
import helmet from 'helmet';
import { TelemetryObservabilityMiddleware, TelemetryService } from './captain-platform/observability/telemetry.service';
import {
  ApiHardeningMiddleware,
  NoSqlSanitizationPipe,
  SecureErrorFilter,
} from './captain-platform/security/api-hardening';
import { KmsEnvelopeService } from './captain-platform/security/kms-envelope.service';
import { RedisClusterService } from './captain-platform/cache/redis-cluster.service';
import { resolveCorsOriginConfig } from './common/security.util';
import { UserPlatformModule } from './user-platform/user-platform.module';

async function bootstrapUserPlatform(): Promise<void> {
  const port = parseInt(process.env.USER_PLATFORM_PORT ?? process.env.PORT ?? '3003', 10);
  const app = await NestFactory.create(
    UserPlatformModule.register({ standaloneAdminUsers: true }),
  );

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);

  app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
  app.use(compression({ threshold: 1024 }));
  app.use(json({ limit: '1mb' }));
  app.enableCors({ origin: resolveCorsOriginConfig(), credentials: true });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new NoSqlSanitizationPipe(),
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new SecureErrorFilter(app.get(KmsEnvelopeService)));
  app.enableShutdownHooks();

  const telemetry = app.get(TelemetryService);
  const redis = app.get(RedisClusterService);
  const hardening = new ApiHardeningMiddleware(redis);
  app.use((req: any, res: any, next: any) =>
    new TelemetryObservabilityMiddleware(telemetry).use(req, res, next),
  );
  app.use((req: any, res: any, next: any) =>
    hardening.use(req, res, next).catch(next),
  );

  await app.listen(port, '0.0.0.0');
  console.log(`[RIDS Captain User Management Service] listening on port ${port}`);
}

bootstrapUserPlatform().catch((err) => {
  console.error('Failed to bootstrap User Platform:', err);
  process.exit(1);
});
