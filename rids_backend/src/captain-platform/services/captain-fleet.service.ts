import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainAccountStatus,
  CaptainDoc,
  CaptainDocStatus,
  CaptainDocType,
  CaptainDocumentRecord,
  CaptainUser,
  CaptainUserDocument,
  CaptainVehicle,
  CaptainVehicleDocument,
  CaptainVerification,
  CaptainVerificationDocument,
  DataAccessLog,
  DataAccessLogDocument,
  VerificationState,
} from '../database/schemas';
import { CaptainAuthContext } from '../security/captain-zero-trust.guard';
import { CaptainDocumentStorageService } from '../security/document-storage.service';
import { KmsEnvelopeService } from '../security/kms-envelope.service';
import { SecurityMonitoringService } from '../security/security-monitoring.service';
import { CaptainIdentityAuthService } from './captain-identity.service';

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'application/pdf',
]);
const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024;

@Injectable()
export class CaptainFleetService {
  private readonly cfg = loadCaptainPlatformConfig();

  constructor(
    @InjectModel(CaptainUser.name, CAPTAIN_DB_CONNECTION)
    private readonly userModel: Model<CaptainUserDocument>,
    @InjectModel(CaptainVehicle.name, CAPTAIN_DB_CONNECTION)
    private readonly vehicleModel: Model<CaptainVehicleDocument>,
    @InjectModel(CaptainDoc.name, CAPTAIN_DB_CONNECTION)
    private readonly docModel: Model<CaptainDocumentRecord>,
    @InjectModel(CaptainVerification.name, CAPTAIN_DB_CONNECTION)
    private readonly verificationModel: Model<CaptainVerificationDocument>,
    @InjectModel(DataAccessLog.name, CAPTAIN_DB_CONNECTION)
    private readonly accessLogModel: Model<DataAccessLogDocument>,
    private readonly kms: KmsEnvelopeService,
    private readonly docStorage: CaptainDocumentStorageService,
    private readonly identity: CaptainIdentityAuthService,
    private readonly monitoring: SecurityMonitoringService,
  ) {}

  async upsertVehicle(input: {
    captainUuid: string;
    category: string;
    model: string;
    color?: string;
    registrationNumber: string;
    passengerCapacity: number;
  }) {
    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    return this.vehicleModel.findOneAndUpdate(
      { registrationNumber: input.registrationNumber.toUpperCase().trim() },
      {
        $setOnInsert: { vehicleUuid: uuidv4() },
        $set: {
          captainUserId: user._id,
          captainUuid: input.captainUuid,
          category: input.category,
          model: input.model,
          color: input.color,
          passengerCapacity: input.passengerCapacity,
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
  }

  async uploadProtectedDocument(input: {
    captainUuid: string;
    docType: CaptainDocType | string;
    rawDocNumber: string;
    mimeType?: string;
    fileSizeBytes?: number;
    fileContentSample?: string;
    expiryDate?: string;
  }) {
    if (String(input.docType).toUpperCase().includes('AADHAAR')) {
      throw new BadRequestException(
        'PRIVACY POLICY BLOCK: Raw Aadhaar storage prohibited. Use authorized KYC verification ref.',
      );
    }

    const mime = (input.mimeType ?? 'application/pdf').toLowerCase();
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mime)) {
      throw new BadRequestException(`Unsupported MIME type "${mime}".`);
    }

    if (
      input.fileSizeBytes !== undefined &&
      (input.fileSizeBytes <= 0 || input.fileSizeBytes > MAX_DOCUMENT_SIZE_BYTES)
    ) {
      throw new BadRequestException('Invalid document size (max 5 MB).');
    }

    if (input.fileContentSample) {
      const sample = input.fileContentSample;
      if (
        sample.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE') ||
        sample.startsWith('MZ') ||
        sample.toLowerCase().includes('<script')
      ) {
        await this.monitoring.raiseIncident({
          subjectUuid: input.captainUuid,
          category: 'UNAUTHORIZED_DOCUMENT_ACCESS',
          severity: 'HIGH',
          evidenceSummary: 'Malware/executable signature rejected in document upload.',
        });
        throw new BadRequestException('MALWARE SCAN REJECTED: Suspicious upload signature.');
      }
    }

    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    const documentUuid = uuidv4();
    const privateObjectKey = this.docStorage.buildPrivateObjectKey(
      input.captainUuid,
      input.docType,
    );

    const doc = await this.docModel.findOneAndUpdate(
      { captainUuid: input.captainUuid, docType: input.docType },
      {
        $setOnInsert: { documentUuid },
        $set: {
          captainUserId: user._id,
          docNumberHash: this.kms.blindIndex(input.rawDocNumber),
          docNumberEncrypted: this.kms.encrypt(input.rawDocNumber.trim(), {
            actorUuid: input.captainUuid,
            purpose: 'DOCUMENT_STORAGE',
          }),
          docNumberMasked: this.kms.maskIdentifier(input.rawDocNumber),
          privateObjectKey,
          kmsKeyId: this.cfg.privateDocsKmsKeyId,
          expiryDate: input.expiryDate ? new Date(input.expiryDate) : undefined,
          status: CaptainDocStatus.UNDER_REVIEW,
        },
      },
      { upsert: true, new: true, runValidators: true },
    );

    return {
      documentUuid: doc.documentUuid,
      docType: doc.docType,
      docNumberMasked: doc.docNumberMasked,
      status: doc.status,
      expiryDate: doc.expiryDate,
    };
  }

  async issueSignedDocumentUrl(documentUuid: string, auth: CaptainAuthContext) {
    const doc = await this.docModel.findOne({ documentUuid }).lean();
    if (!doc) throw new NotFoundException('Document not found.');

    const isPrivileged =
      auth.roles.includes('CAPTAIN_COMPLIANCE') ||
      (auth.roles.includes('SUPER_ADMIN') && auth.mfaVerified !== false);
    if (!isPrivileged && doc.captainUuid !== auth.actorUuid) {
      await this.accessLogModel.create({
        accessUuid: uuidv4(),
        actorUuid: auth.actorUuid,
        actorRole: auth.roles[0] ?? 'UNKNOWN',
        subjectCaptainUuid: doc.captainUuid,
        resourceType: `DOCUMENT:${doc.docType}`,
        purpose: 'SIGNED_URL_REQUEST',
        outcome: 'DENIED',
      });
      await this.monitoring.raiseIncident({
        subjectUuid: auth.actorUuid,
        category: 'UNAUTHORIZED_DOCUMENT_ACCESS',
        severity: 'HIGH',
        evidenceSummary: `Unauthorized document download attempt for ${documentUuid}`,
      });
      throw new ForbiddenException('Access denied.');
    }

    const signed = this.docStorage.signPrivateDocumentUrl({
      documentUuid: doc.documentUuid,
      captainUuid: doc.captainUuid,
      viewerUuid: auth.actorUuid,
      viewerRole: auth.roles[0] ?? 'CAPTAIN',
    });

    await this.accessLogModel.create({
      accessUuid: uuidv4(),
      actorUuid: auth.actorUuid,
      actorRole: auth.roles[0] ?? 'CAPTAIN',
      subjectCaptainUuid: doc.captainUuid,
      resourceType: `DOCUMENT:${doc.docType}`,
      purpose: 'COMPLIANCE_OR_OWNER_REVIEW',
      outcome: 'ALLOWED',
    });

    return {
      documentUuid: doc.documentUuid,
      docType: doc.docType,
      docNumberMasked: doc.docNumberMasked,
      signedUrl: signed.signedUrl,
      expiresAt: signed.expiresAt,
    };
  }

  async verifyCaptainEligibility(input: {
    captainUuid: string;
    reviewerUuid: string;
    status: VerificationState;
    decisionNotes?: string;
  }) {
    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    const docs = await this.docModel.find({ captainUuid: input.captainUuid }).lean();
    const expired = docs.some(
      (d) =>
        d.status === CaptainDocStatus.EXPIRED ||
        (d.expiryDate && d.expiryDate.getTime() < Date.now()),
    );

    const eligibleToDrive =
      input.status === VerificationState.APPROVED && !expired && docs.length > 0;

    if (eligibleToDrive) {
      await this.docModel.updateMany(
        { captainUuid: input.captainUuid },
        { $set: { status: CaptainDocStatus.APPROVED } },
      );
      await this.vehicleModel.updateMany(
        { captainUuid: input.captainUuid },
        { $set: { isVerified: true } },
      );
      user.accountStatus = CaptainAccountStatus.ACTIVE;
      await user.save();
    }

    const verification = await this.verificationModel.findOneAndUpdate(
      { captainUuid: input.captainUuid },
      {
        $set: {
          captainUserId: user._id,
          overallStatus: expired ? VerificationState.EXPIRED : input.status,
          eligibleToDrive,
          reviewerUuid: input.reviewerUuid,
          decisionNotes: input.decisionNotes,
          reviewedAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );

    await this.identity.logAudit({
      actorUuid: input.reviewerUuid,
      actorRole: 'CAPTAIN_COMPLIANCE',
      action: 'CAPTAIN_VERIFICATION_DECISION',
      collectionName: 'captain_verifications',
      targetUuid: input.captainUuid,
      diffSummary: { overallStatus: verification.overallStatus, eligibleToDrive },
    });

    return verification;
  }
}
