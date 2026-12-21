import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import {
  CaptainAuditLog,
  CaptainAuditLogSchema,
  CaptainAutoAccept,
  CaptainAutoAcceptSchema,
  CaptainAvailability,
  CaptainAvailabilitySchema,
  CaptainConsent,
  CaptainConsentSchema,
  CaptainDevice,
  CaptainDeviceSchema,
  CaptainDoc,
  CaptainDocSchema,
  CaptainEarnings,
  CaptainEarningsSchema,
  CaptainLocation,
  CaptainLocationHistory,
  CaptainLocationHistorySchema,
  CaptainLocationSchema,
  CaptainNotification,
  CaptainNotificationSchema,
  CaptainPayout,
  CaptainPayoutSchema,
  CaptainProfile,
  CaptainProfileSchema,
  CaptainRidePreferences,
  CaptainRidePreferencesSchema,
  CaptainRideRequest,
  CaptainRideRequestSchema,
  CaptainSecurityLog,
  CaptainSecurityLogSchema,
  CaptainSession,
  CaptainSessionSchema,
  CaptainSubscription,
  CaptainSubscriptionSchema,
  CaptainSupport,
  CaptainSupportSchema,
  CaptainUser,
  CaptainUserSchema,
  CaptainVehicle,
  CaptainVehicleSchema,
  CaptainVerification,
  CaptainVerificationSchema,
  CaptainWallet,
  CaptainWalletSchema,
  DataAccessLog,
  DataAccessLogSchema,
  DataProcessingRecord,
  DataProcessingSchema,
  DataRetentionRecord,
  DataRetentionSchema,
  DeletionRequestRecord,
  DeletionRequestSchema,
  FinancialLedger,
  FinancialLedgerSchema,
  PrivacyConsentRecord,
  PrivacyConsentSchema,
  PrivacyRequestRecord,
  PrivacyRequestSchema,
  SecurityIncident,
  SecurityIncidentSchema,
  ThirdPartySharingRecord,
  ThirdPartySharingSchema,
} from './schemas';

export const CAPTAIN_DB_CONNECTION = 'rids_captain_db';

export const CAPTAIN_MONGOOSE_MODELS = [
  { name: CaptainUser.name, schema: CaptainUserSchema },
  { name: CaptainProfile.name, schema: CaptainProfileSchema },
  { name: CaptainSession.name, schema: CaptainSessionSchema },
  { name: CaptainDevice.name, schema: CaptainDeviceSchema },
  { name: CaptainVehicle.name, schema: CaptainVehicleSchema },
  { name: CaptainDoc.name, schema: CaptainDocSchema },
  { name: CaptainVerification.name, schema: CaptainVerificationSchema },
  { name: CaptainLocation.name, schema: CaptainLocationSchema },
  { name: CaptainLocationHistory.name, schema: CaptainLocationHistorySchema },
  { name: CaptainAvailability.name, schema: CaptainAvailabilitySchema },
  { name: CaptainRideRequest.name, schema: CaptainRideRequestSchema },
  { name: CaptainRidePreferences.name, schema: CaptainRidePreferencesSchema },
  { name: CaptainAutoAccept.name, schema: CaptainAutoAcceptSchema },
  { name: CaptainEarnings.name, schema: CaptainEarningsSchema },
  { name: CaptainWallet.name, schema: CaptainWalletSchema },
  { name: CaptainPayout.name, schema: CaptainPayoutSchema },
  { name: CaptainSubscription.name, schema: CaptainSubscriptionSchema },
  { name: CaptainNotification.name, schema: CaptainNotificationSchema },
  { name: CaptainSupport.name, schema: CaptainSupportSchema },
  { name: CaptainConsent.name, schema: CaptainConsentSchema },
  { name: CaptainAuditLog.name, schema: CaptainAuditLogSchema },
  { name: CaptainSecurityLog.name, schema: CaptainSecurityLogSchema },
  { name: FinancialLedger.name, schema: FinancialLedgerSchema },
  { name: PrivacyConsentRecord.name, schema: PrivacyConsentSchema },
  { name: PrivacyRequestRecord.name, schema: PrivacyRequestSchema },
  { name: DataAccessLog.name, schema: DataAccessLogSchema },
  { name: DataRetentionRecord.name, schema: DataRetentionSchema },
  { name: DeletionRequestRecord.name, schema: DeletionRequestSchema },
  { name: DataProcessingRecord.name, schema: DataProcessingSchema },
  { name: ThirdPartySharingRecord.name, schema: ThirdPartySharingSchema },
  { name: SecurityIncident.name, schema: SecurityIncidentSchema },
];

@Module({
  imports: [
    MongooseModule.forRootAsync({
      connectionName: CAPTAIN_DB_CONNECTION,
      useFactory: () => {
        const cfg = loadCaptainPlatformConfig();
        if (!cfg.mongodbUri) {
          throw new Error(
            'CAPTAIN_MONGODB_URI is required to connect to rids_captain_db.',
          );
        }
        return {
          uri: cfg.mongodbUri,
          dbName: cfg.dbName,
          retryWrites: true,
          w: 'majority',
          readPreference:
            process.env.MONGO_READ_PREFERENCE === 'secondaryPreferred'
              ? 'secondaryPreferred'
              : 'primary',
          tls:
            cfg.mongodbUri.startsWith('mongodb+srv://') ||
            cfg.nodeEnv === 'production',
          maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE ?? 100),
          minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE ?? 10),
          maxConnecting: Number(process.env.MONGO_MAX_CONNECTING ?? 4),
          waitQueueTimeoutMS: Number(
            process.env.MONGO_WAIT_QUEUE_TIMEOUT_MS ?? 5000,
          ),
          socketTimeoutMS: 20000,
          connectTimeoutMS: 8000,
          serverSelectionTimeoutMS: 8000,
          autoIndex: cfg.nodeEnv === 'test',
          lazyConnection: cfg.nodeEnv === 'development',
          connectionFactory: (connection: any) => {
            connection.on('error', (err: Error) => {
              console.warn(`[rids_captain_db] MongoDB warning: ${err.message}`);
            });
            return connection;
          },
        };
      },
    }),
    MongooseModule.forFeature(CAPTAIN_MONGOOSE_MODELS, CAPTAIN_DB_CONNECTION),
  ],
  exports: [MongooseModule],
})
export class CaptainMongoModule {}
