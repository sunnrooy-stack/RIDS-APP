import mongoose, { Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { loadCaptainPlatformConfig } from '../src/captain-platform/config/captain-db.config';
import { CAPTAIN_MONGOOSE_MODELS } from '../src/captain-platform/database/captain-mongo.module';
import {
  CaptainAccountStatus,
  CaptainAutoAccept,
  CaptainAvailability,
  CaptainConsent,
  CaptainDoc,
  CaptainDocStatus,
  CaptainDocType,
  CaptainLocation,
  CaptainProfile,
  CaptainRidePreferences,
  CaptainSubscription,
  CaptainUser,
  CaptainVehicle,
  CaptainVerification,
  CaptainWallet,
  VerificationState,
} from '../src/captain-platform/database/schemas';
import { KmsEnvelopeService } from '../src/captain-platform/security/kms-envelope.service';
import { runCaptainDbMigrations } from './captain-db-migrate';

async function seed() {
  const cfg = loadCaptainPlatformConfig();
  if (!cfg.mongodbUri) throw new Error('CAPTAIN_MONGODB_URI required.');
  if (cfg.nodeEnv === 'production') {
    throw new Error('Refusing sample seed in production.');
  }

  const conn = await mongoose
    .createConnection(cfg.mongodbUri, {
      dbName: cfg.dbName,
      serverSelectionTimeoutMS: 10000,
    })
    .asPromise();

  try {
    await runCaptainDbMigrations(conn);
    for (const m of CAPTAIN_MONGOOSE_MODELS) {
      if (!conn.models[m.name]) conn.model(m.name, m.schema);
    }

    const kms = new KmsEnvelopeService();
    const phone = '+919900112233';
    const phoneHash = kms.blindIndex(phone);
    const UserModel = conn.model(CaptainUser.name);

    let user = await UserModel.findOne({ phoneHash });
    if (!user) {
      const captainUuid = uuidv4();
      user = await UserModel.create({
        captainUuid,
        phoneHash,
        phoneEncrypted: kms.encrypt(phone),
        phoneMasked: kms.maskPhone(phone),
        accountStatus: CaptainAccountStatus.ACTIVE,
        roles: ['CAPTAIN'],
      });

      await conn.model(CaptainProfile.name).create({
        captainUserId: user._id,
        captainUuid,
        displayName: 'Vikram (Sample)',
        fullNameEncrypted: kms.encrypt('Vikram Gowda'),
        workingCity: 'Bengaluru',
        serviceCategories: ['AUTO'],
        ratingAverage: 4.9,
      });

      await conn.model(CaptainVehicle.name).create({
        captainUserId: user._id,
        captainUuid,
        vehicleUuid: uuidv4(),
        category: 'AUTO',
        model: 'Bajaj RE Compact',
        registrationNumber: 'KA01AB9988',
        passengerCapacity: 3,
        isVerified: true,
      });

      await conn.model(CaptainDoc.name).create({
        captainUserId: user._id,
        captainUuid,
        documentUuid: uuidv4(),
        docType: CaptainDocType.DRIVING_LICENCE,
        docNumberHash: kms.blindIndex('KA0120220001234'),
        docNumberEncrypted: kms.encrypt('KA0120220001234'),
        docNumberMasked: kms.maskIdentifier('KA0120220001234'),
        privateObjectKey: `gs://${cfg.privateDocsBucket}/captains/${captainUuid}/dl/sample.enc`,
        kmsKeyId: cfg.privateDocsKmsKeyId,
        expiryDate: new Date('2032-12-31'),
        status: CaptainDocStatus.APPROVED,
      });

      await conn.model(CaptainVerification.name).create({
        captainUserId: user._id,
        captainUuid,
        overallStatus: VerificationState.APPROVED,
        eligibleToDrive: true,
        decisionNotes: 'Sample dev seed approval',
        reviewedAt: new Date(),
      });

      await conn.model(CaptainLocation.name).create({
        captainUserId: user._id,
        captainUuid,
        location: { type: 'Point', coordinates: [77.5946, 12.9716] },
        workingCity: 'Bengaluru',
        isSharingEnabled: true,
      });

      await conn.model(CaptainAvailability.name).create({
        captainUserId: user._id,
        captainUuid,
        isOnline: true,
        isAvailableForDispatch: true,
        activeVehicleCategory: 'AUTO',
        serviceCity: 'Bengaluru',
      });

      await conn.model(CaptainRidePreferences.name).create({
        captainUserId: user._id,
        captainUuid,
        preferredPickupZones: ['MG Road'],
      });

      await conn.model(CaptainAutoAccept.name).create({
        captainUserId: user._id,
        captainUuid,
        enabled: false,
        explicitConsentGiven: false,
        minFareInr: Types.Decimal128.fromString('50.00'),
      });

      await conn.model(CaptainWallet.name).create({
        captainUserId: user._id,
        captainUuid,
        currency: 'INR',
        availableBalanceInr: Types.Decimal128.fromString('1450.50'),
      });

      await conn.model(CaptainSubscription.name).create({
        subscriptionUuid: uuidv4(),
        captainUserId: user._id,
        captainUuid,
        planCode: 'MONTHLY_PRO',
        amountInr: Types.Decimal128.fromString('570.00'),
        gatewayOrderId: 'order_seed_monthly_570',
        gatewayPaymentId: 'pay_seed_monthly_570',
        serverVerified: true,
        explicitRenewalConsent: true,
        status: 'ACTIVE',
      });

      await conn.model(CaptainConsent.name).create({
        captainUuid,
        consentType: 'TERMS_OF_SERVICE',
        policyVersion: '2026.1',
        granted: true,
      });
    }

    console.log(`[rids_captain_db seed] Sample Captain ready: ${user.captainUuid}`);
  } finally {
    await conn.close();
  }
}

seed().catch((err) => {
  console.error('[rids_captain_db seed] Failed:', err);
  process.exit(1);
});
