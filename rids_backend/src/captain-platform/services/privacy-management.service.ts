import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainAvailability,
  CaptainAvailabilityDocument,
  CaptainLocation,
  CaptainLocationDocument,
  DataAccessLog,
  DataAccessLogDocument,
  DataProcessingDocument,
  DataProcessingRecord,
  DataRetentionDocument,
  DataRetentionRecord,
  DeletionRequestDocument,
  DeletionRequestRecord,
  PrivacyConsentDocument,
  PrivacyConsentRecord,
  PrivacyRequestDocument,
  PrivacyRequestRecord,
  ThirdPartySharingDocument,
  ThirdPartySharingRecord,
} from '../database/schemas';
import { KmsEnvelopeService } from '../security/kms-envelope.service';
import { CaptainIdentityAuthService } from './captain-identity.service';

@Injectable()
export class PrivacyManagementService {
  constructor(
    @InjectModel(PrivacyConsentRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly consentModel: Model<PrivacyConsentDocument>,
    @InjectModel(PrivacyRequestRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly requestModel: Model<PrivacyRequestDocument>,
    @InjectModel(DataAccessLog.name, CAPTAIN_DB_CONNECTION)
    private readonly accessLogModel: Model<DataAccessLogDocument>,
    @InjectModel(DataRetentionRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly retentionModel: Model<DataRetentionDocument>,
    @InjectModel(DeletionRequestRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly deletionModel: Model<DeletionRequestDocument>,
    @InjectModel(DataProcessingRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly processingModel: Model<DataProcessingDocument>,
    @InjectModel(ThirdPartySharingRecord.name, CAPTAIN_DB_CONNECTION)
    private readonly sharingModel: Model<ThirdPartySharingDocument>,
    @InjectModel(CaptainLocation.name, CAPTAIN_DB_CONNECTION)
    private readonly locationModel: Model<CaptainLocationDocument>,
    @InjectModel(CaptainAvailability.name, CAPTAIN_DB_CONNECTION)
    private readonly availabilityModel: Model<CaptainAvailabilityDocument>,
    private readonly identity: CaptainIdentityAuthService,
    private readonly kms: KmsEnvelopeService,
    private readonly redis: RedisClusterService,
  ) {}

  async recordPurposeConsent(input: {
    captainUuid: string;
    purposeCode: string;
    noticeVersion: string;
    noticeSummary: string;
    granted: boolean;
    ipAddress?: string;
  }) {
    const rec = await this.consentModel.create({
      consentUuid: uuidv4(),
      captainUuid: input.captainUuid,
      purposeCode: input.purposeCode,
      noticeVersion: input.noticeVersion,
      noticeSummary: input.noticeSummary,
      granted: input.granted,
      ...(!input.granted ? { withdrawnAt: new Date() } : {}),
      ipHash: input.ipAddress ? this.kms.sha256(input.ipAddress) : undefined,
    });

    if (!input.granted && input.purposeCode === 'GPS_WORK_TRACKING') {
      await this.locationModel.updateOne(
        { captainUuid: input.captainUuid },
        { $set: { isSharingEnabled: false } },
      );
      await this.availabilityModel.updateOne(
        { captainUuid: input.captainUuid },
        { $set: { isOnline: false, isAvailableForDispatch: false } },
      );
      await this.redis.set(`captain_geo:${input.captainUuid}`, '', 1);
    }

    return rec;
  }

  async submitPrivacyRequest(input: {
    captainUuid: string;
    requestType:
      | 'ACCESS'
      | 'CORRECTION'
      | 'ERASURE'
      | 'PORTABILITY'
      | 'GRIEVANCE'
      | 'CONSENT_WITHDRAWAL';
    details: string;
  }) {
    const slaDueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const reqRecord = await this.requestModel.create({
      requestUuid: uuidv4(),
      captainUuid: input.captainUuid,
      requestType: input.requestType,
      details: input.details,
      slaDueAt,
    });

    if (input.requestType === 'ERASURE') {
      await this.deletionModel.create({
        deletionUuid: uuidv4(),
        captainUuid: input.captainUuid,
        reason: input.details,
        status: 'REQUESTED',
      });
    }

    await this.identity.logAudit({
      actorUuid: input.captainUuid,
      actorRole: 'CAPTAIN',
      action: `DPDP_${input.requestType}_REQUESTED`,
      collectionName: 'privacy_requests',
      targetUuid: reqRecord.requestUuid,
    });

    return reqRecord;
  }

  async fulfillErasureRequest(
    captainUuid: string,
    deletionUuid: string,
    officerUuid: string,
  ) {
    const delRec = await this.deletionModel.findOne({ deletionUuid, captainUuid });
    if (!delRec) throw new NotFoundException('Deletion request not found.');

    await this.identity.executePrivacyAnonymization(captainUuid, officerUuid);
    delRec.status = 'ANONYMIZED';
    delRec.financialLedgerRetainedAnonymized = true;
    delRec.executedAt = new Date();
    await delRec.save();

    await this.requestModel.updateMany(
      { captainUuid, requestType: 'ERASURE', status: { $ne: 'COMPLETED' } },
      { $set: { status: 'COMPLETED', completedAt: new Date(), grievanceOfficerUuid: officerUuid } },
    );

    return delRec;
  }

  async exportCaptainPortabilityData(
    captainUuid: string,
    actorUuid: string,
    actorRole: string,
  ) {
    await this.accessLogModel.create({
      accessUuid: uuidv4(),
      actorUuid,
      actorRole,
      subjectCaptainUuid: captainUuid,
      resourceType: 'CAPTAIN_PORTABILITY_EXPORT',
      purpose: 'DPDP_DATA_PORTABILITY',
      outcome: 'ALLOWED',
    });

    const profile = await this.identity.getCaptainProfile(captainUuid, true);
    const consents = await this.consentModel.find({ captainUuid }).lean();
    return { exportedAt: new Date().toISOString(), profile, consents };
  }

  async seedComplianceCatalog() {
    await this.retentionModel.updateOne(
      { collectionName: 'captain_location_history' },
      {
        $set: {
          policyUuid: 'ret-gps-90d',
          retentionDays: 90,
          legalBasis: 'Operational safety & trip dispute resolution',
          disposalMethod: 'TTL_AUTO_PURGE',
        },
      },
      { upsert: true },
    );
    await this.retentionModel.updateOne(
      { collectionName: 'captain_security_logs' },
      {
        $set: {
          policyUuid: 'ret-sec-365d',
          retentionDays: 365,
          legalBasis: 'CERT-In 180-day minimum & DPDP Rules 1-year log retention',
          disposalMethod: 'TTL_AUTO_PURGE',
        },
      },
      { upsert: true },
    );
    await this.processingModel.updateOne(
      { activityUuid: 'ropa-captain-dispatch' },
      {
        $set: {
          activityName: 'Captain Ride Dispatch & Verification',
          purpose: 'Matching verified Indian Bike/Auto/Cab drivers with ride requests',
          dataCategories: ['Encrypted Contact', 'KMS KYC Refs', 'Active Work GeoJSON'],
          dpdpLegalBasis: 'Consent + Legitimate Fulfillment (DPDP 2023)',
          storageJurisdiction: 'India (Mumbai ap-south-1)',
          usedForUnrelatedAdvertising: false,
        },
      },
      { upsert: true },
    );
    await this.sharingModel.updateOne(
      { sharingUuid: 'dpa-razorpay-india' },
      {
        $set: {
          processorName: 'Authorized Indian Payment Gateway (Razorpay)',
          serviceCategory: 'Subscriptions & Payout Settlements',
          sharedFields: ['captainUuid', 'amountInr', 'gatewayOrderId'],
          dpaSigned: true,
          transferSecurity: 'TLS 1.3 + HMAC-SHA256 Signed Webhooks',
        },
      },
      { upsert: true },
    );
    return { initialized: true };
  }
}
