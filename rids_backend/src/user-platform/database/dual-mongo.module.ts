import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { loadUserPlatformConfig } from '../config/user-platform.config';
import { SECURITY_DB_MODELS } from './schemas/security-db.schemas';
import { USER_DB_MODELS } from './schemas/user-db.schemas';

export const RIDS_USER_DB_CONNECTION = 'rids_user_db';
export const RIDS_SECURITY_DB_CONNECTION = 'rids_security_db';

function buildMongoConnectionOptions(uri: string, dbName: string) {
  const cfg = loadUserPlatformConfig();
  return {
    uri,
    dbName,
    maxPoolSize: cfg.poolMaxSize,
    minPoolSize: cfg.poolMinSize,
    waitQueueTimeoutMS: cfg.waitQueueTimeoutMs,
    serverSelectionTimeoutMS: cfg.serverSelectionTimeoutMs,
    socketTimeoutMS: 20_000,
    connectTimeoutMS: 10_000,
    retryWrites: true,
    retryReads: true,
    autoIndex: cfg.nodeEnv === 'test',
    lazyConnection: cfg.nodeEnv === 'development',
    connectionFactory: (connection: any) => {
      connection.on('error', (err: Error) => {
        console.warn(`[${dbName}] MongoDB warning: ${err.message}`);
      });
      return connection;
    },
  };
}

@Module({
  imports: [
    MongooseModule.forRootAsync({
      connectionName: RIDS_USER_DB_CONNECTION,
      useFactory: () => {
        const cfg = loadUserPlatformConfig();
        return buildMongoConnectionOptions(cfg.userDbUri, cfg.userDbName);
      },
    }),
    MongooseModule.forRootAsync({
      connectionName: RIDS_SECURITY_DB_CONNECTION,
      useFactory: () => {
        const cfg = loadUserPlatformConfig();
        return buildMongoConnectionOptions(
          cfg.securityDbUri,
          cfg.securityDbName,
        );
      },
    }),
    MongooseModule.forFeature(USER_DB_MODELS, RIDS_USER_DB_CONNECTION),
    MongooseModule.forFeature(SECURITY_DB_MODELS, RIDS_SECURITY_DB_CONNECTION),
  ],
  exports: [MongooseModule],
})
export class DualUserSecurityMongoModule {}
