import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { NoSqlSanitizationPipe } from './captain-platform/security/api-hardening';
import { resolveCorsOriginConfig } from './common/security.util';
import { loadConfig } from './config/env';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await NestFactory.create(AppModule);

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);

  app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
  app.use(compression({ threshold: 1024 }));
  app.enableCors({
    origin: resolveCorsOriginConfig(),
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new NoSqlSanitizationPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(config.port);
  console.log(`RIDS Backend listening on http://0.0.0.0:${config.port}/api/v1`);
}

bootstrap().catch((err) => {
  console.error('Failed to start RIDS Backend:', err);
  process.exit(1);
});
