import * as dotenv from 'dotenv';
import * as dns from 'node:dns';

dotenv.config();

export interface UserPlatformConfig {
  nodeEnv: string;
  userDbUri: string;
  userDbName: string;
  securityDbUri: string;
  securityDbName: string;
  accessJwtSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlDays: number;
  maxConcurrentSessions: number;
  poolMaxSize: number;
  poolMinSize: number;
  waitQueueTimeoutMs: number;
  serverSelectionTimeoutMs: number;
  maxInFlightRequests: number;
}

const FORBIDDEN_SHARED_DBS = [
  'rids_customer',
  'rids_customer_db',
  'rids_admin',
  'rids_admin_db',
  'rids_captain_db',
];

function normalizeDnsForSrv(uri: string): void {
  const currentDns = dns.getServers();
  if (
    uri.startsWith('mongodb+srv://') &&
    currentDns.every((s) => s === '127.0.0.1' || s === '::1')
  ) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
}

export function loadUserPlatformConfig(): UserPlatformConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const userDbName = (process.env.USER_MONGODB_DB_NAME ?? 'rids_user_db').trim();
  const securityDbName = (
    process.env.SECURITY_MONGODB_DB_NAME ?? 'rids_security_db'
  ).trim();
  const userDbUri = (process.env.USER_MONGODB_URI ?? '').trim();
  const securityDbUri = (process.env.SECURITY_MONGODB_URI ?? '').trim();

  if (userDbName !== 'rids_user_db') {
    throw new Error(
      `FATAL DB ISOLATION: USER_MONGODB_DB_NAME must be "rids_user_db", got "${userDbName}".`,
    );
  }
  if (securityDbName !== 'rids_security_db') {
    throw new Error(
      `FATAL DB ISOLATION: SECURITY_MONGODB_DB_NAME must be "rids_security_db", got "${securityDbName}".`,
    );
  }

  for (const forbidden of FORBIDDEN_SHARED_DBS) {
    if (
      userDbUri.toLowerCase().includes(`/${forbidden}`) ||
      securityDbUri.toLowerCase().includes(`/${forbidden}`)
    ) {
      throw new Error(
        `FATAL DB ISOLATION: Cannot point user/security databases to "${forbidden}".`,
      );
    }
  }

  if (
    nodeEnv === 'production' &&
    userDbUri &&
    securityDbUri &&
    userDbUri === securityDbUri
  ) {
    throw new Error(
      'FATAL DB SECURITY: Production requires distinct credentials and URIs for rids_user_db and rids_security_db.',
    );
  }

  if (userDbUri) normalizeDnsForSrv(userDbUri);
  if (securityDbUri) normalizeDnsForSrv(securityDbUri);

  const accessJwtSecret =
    process.env.USER_JWT_SECRET ??
    process.env.CAPTAIN_JWT_SECRET ??
    'rids-captain-user-jwt-secret-change-in-production-32chars';

  if (nodeEnv === 'production' && accessJwtSecret.length < 32) {
    throw new Error(
      'FATAL: USER_JWT_SECRET must be >= 32 characters in production.',
    );
  }

  return {
    nodeEnv,
    userDbUri,
    userDbName,
    securityDbUri,
    securityDbName,
    accessJwtSecret,
    accessTokenTtl: process.env.USER_ACCESS_TOKEN_TTL ?? '15m',
    refreshTokenTtlDays: parseInt(
      process.env.USER_REFRESH_TOKEN_TTL_DAYS ?? '30',
      10,
    ),
    maxConcurrentSessions: parseInt(
      process.env.USER_MAX_CONCURRENT_SESSIONS ?? '5',
      10,
    ),
    poolMaxSize: parseInt(process.env.MONGO_MAX_POOL_SIZE ?? '100', 10),
    poolMinSize: parseInt(process.env.MONGO_MIN_POOL_SIZE ?? '10', 10),
    waitQueueTimeoutMs: parseInt(
      process.env.MONGO_WAIT_QUEUE_TIMEOUT_MS ?? '5000',
      10,
    ),
    serverSelectionTimeoutMs: parseInt(
      process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS ?? '5000',
      10,
    ),
    maxInFlightRequests: parseInt(
      process.env.USER_MAX_IN_FLIGHT_REQUESTS ?? '2500',
      10,
    ),
  };
}
