import * as dotenv from 'dotenv';
import * as dns from 'node:dns';

dotenv.config();

export interface CaptainPlatformConfig {
  nodeEnv: string;
  mongodbUri: string;
  dbName: string;
  redisUrl: string;
  redisEnabled: boolean;
  redisClusterNodes: string;
  redisTls: boolean;
  kafkaEnabled: boolean;
  kafkaBrokers: string;
  dataEncryptionKeyHex: string;
  blindIndexKeyHex: string;
  jwtSecret: string;
  docSigningSecret: string;
  docUrlTtlSeconds: number;
  crossDbBridgeSecret: string;
  gpsHistoryRetentionDays: number;
  securityLogRetentionDays: number;
  privateDocsBucket: string;
  privateDocsKmsKeyId: string;
}

const FORBIDDEN_SHARED_DBS = [
  'rids_customer',
  'rids_customer_db',
  'rids_admin',
  'rids_admin_db',
];

export function loadCaptainPlatformConfig(): CaptainPlatformConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const dbName = (process.env.CAPTAIN_MONGODB_DB_NAME ?? 'rids_captain_db').trim();
  const mongodbUri = (process.env.CAPTAIN_MONGODB_URI ?? '').trim();

  if (dbName !== 'rids_captain_db') {
    throw new Error(
      `FATAL ISOLATION VIOLATION: CAPTAIN_MONGODB_DB_NAME must be "rids_captain_db", got "${dbName}".`,
    );
  }

  for (const forbidden of FORBIDDEN_SHARED_DBS) {
    if (mongodbUri.toLowerCase().includes(`/${forbidden}`)) {
      throw new Error(
        `FATAL ISOLATION VIOLATION: rids_captain_db cannot connect to shared database "${forbidden}".`,
      );
    }
  }

  // On Windows where Node c-ares sees only loopback DNS, resolve Atlas SRV records reliably
  const currentDns = dns.getServers();
  if (
    mongodbUri.startsWith('mongodb+srv://') &&
    currentDns.every((s) => s === '127.0.0.1' || s === '::1')
  ) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  const dataEncryptionKeyHex =
    process.env.CAPTAIN_DATA_ENCRYPTION_KEY ??
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const blindIndexKeyHex =
    process.env.CAPTAIN_BLIND_INDEX_KEY ??
    'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

  if (Buffer.from(dataEncryptionKeyHex, 'hex').length !== 32) {
    throw new Error(
      'CAPTAIN_DATA_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).',
    );
  }

  const jwtSecret =
    process.env.CAPTAIN_JWT_SECRET ??
    'rids-captain-isolated-jwt-secret-change-in-production-32chars';

  if (nodeEnv === 'production' && (!mongodbUri || jwtSecret.length < 32)) {
    throw new Error(
      'FATAL: CAPTAIN_MONGODB_URI and strong CAPTAIN_JWT_SECRET required in production.',
    );
  }

  return {
    nodeEnv,
    mongodbUri,
    dbName,
    redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379/2',
    redisEnabled: process.env.REDIS_ENABLED === 'true',
    redisClusterNodes: (process.env.REDIS_CLUSTER_NODES ?? '').trim(),
    redisTls: process.env.REDIS_TLS === 'true',
    kafkaEnabled: process.env.KAFKA_ENABLED === 'true',
    kafkaBrokers: process.env.KAFKA_BROKERS ?? '127.0.0.1:9092',
    dataEncryptionKeyHex,
    blindIndexKeyHex,
    jwtSecret,
    docSigningSecret:
      process.env.CAPTAIN_DOC_SIGNING_SECRET ??
      'rids-captain-doc-url-signing-secret-change-in-prod-32chars',
    docUrlTtlSeconds: parseInt(
      process.env.CAPTAIN_DOC_URL_TTL_SECONDS ?? '120',
      10,
    ),
    crossDbBridgeSecret:
      process.env.CROSS_DB_BRIDGE_SECRET ??
      'rids-cross-db-hmac-bridge-secret-change-in-prod-32chars',
    gpsHistoryRetentionDays: parseInt(
      process.env.GPS_HISTORY_RETENTION_DAYS ?? '90',
      10,
    ),
    securityLogRetentionDays: parseInt(
      process.env.SECURITY_LOG_RETENTION_DAYS ?? '365',
      10,
    ),
    privateDocsBucket:
      process.env.PRIVATE_DOCS_BUCKET ?? 'rids-captain-private-docs-india',
    privateDocsKmsKeyId:
      process.env.PRIVATE_DOCS_KMS_KEY_ID ??
      'projects/rids-prod/locations/asia-south1/keyRings/captain-ring/cryptoKeys/docs-key',
  };
}
