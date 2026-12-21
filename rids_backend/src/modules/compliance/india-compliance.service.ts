import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as dgram from 'node:dgram';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';

export type DataSubjectType = 'CUSTOMER' | 'DRIVER';

@Injectable()
export class IndiaComplianceService {
  constructor(private readonly dbService: DatabaseService) {}

  private maskPhone(phone: string | null | undefined): string {
    if (!phone) return '***';
    return `${phone.slice(0, 5)}****${phone.slice(-2)}`;
  }

  private maskEmail(email: string | null | undefined): string | null {
    if (!email || !email.includes('@')) return null;
    const [local, domain] = email.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }

  private maskIp(ip?: string): string {
    if (!ip) return 'unknown';
    const parts = ip.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.*.*` : `${ip.slice(0, 6)}:***`;
  }

  getIndependentPrivacyNotice() {
    return {
      noticeVersion: 'DPDP-2025-IN-v2.0',
      title: 'RIDS India Independent Privacy Notice (DPDP Act 2023 & Rules 2025)',
      summary:
        'RIDS processes only the personal data strictly necessary to book, dispatch, navigate, settle fares, and ensure trip safety across India. You can grant or withdraw optional consents at any time as easily as giving consent.',
      dataFiduciary: {
        legalName: 'RIDS Mobility Technologies (India)',
        dpoName: process.env.RIDS_DPO_NAME ?? 'Privacy & Grievance Officer (Designate)',
        dpoEmail: process.env.RIDS_DPO_EMAIL ?? 'privacy@rids.in',
        dpoPhone: process.env.RIDS_DPO_PHONE ?? '+911800000743',
        certInPocEmail: process.env.RIDS_CERTIN_POC_EMAIL ?? 'certin-poc@rids.in',
        grievanceSlaDays: 7,
      },
      purposes: [
        {
          code: 'RIDE_FULFILLMENT',
          title: 'Account & Ride Booking Fulfillment',
          description: 'Mobile OTP verification, pickup/drop matching, trip receipts, and rider-captain coordination.',
          requiredForCoreService: true,
          lawfulBasis: 'CERTAIN_LEGITIMATE_USES / CONTRACT_NECESSITY',
        },
        {
          code: 'SAFETY_SOS',
          title: 'Emergency SOS & Trip Safety',
          description: 'Live trip sharing, SOS incident response, and verification records.',
          requiredForCoreService: true,
          lawfulBasis: 'SAFETY_AND_LEGAL_OBLIGATION',
        },
        {
          code: 'GPS_WORK_TRACKING',
          title: 'Live Driver GPS Dispatch Sharing',
          description: 'Location sharing strictly while Captain status is ONLINE or during an active trip.',
          requiredForCoreService: false,
          lawfulBasis: 'CONSENT',
        },
        {
          code: 'PROMOTIONS_OPTIONAL',
          title: 'Coupon & Promotional Notifications',
          description: 'Optional ride offers, coupons, and referral updates. No behavioral ad tracking.',
          requiredForCoreService: false,
          lawfulBasis: 'CONSENT',
        },
      ],
      disclaimer:
        'Platform readiness and controls are subject to GoI staged commencement notifications and periodic legal review.',
    };
  }

  getSubjectConsents(subjectType: DataSubjectType, subjectId: string) {
    const notice = this.getIndependentPrivacyNotice();
    const rows = this.dbService.db
      .prepare(
        `SELECT purpose_code, notice_version, granted, granted_at, withdrawn_at
         FROM dpdp_consents
         WHERE subject_type = ? AND subject_id = ?
         ORDER BY granted_at DESC`,
      )
      .all(subjectType, subjectId) as Array<{
      purpose_code: string;
      notice_version: string;
      granted: number;
      granted_at: string;
      withdrawn_at: string | null;
    }>;

    const latestByPurpose = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (!latestByPurpose.has(r.purpose_code)) {
        latestByPurpose.set(r.purpose_code, r);
      }
    }

    return notice.purposes.map((p) => {
      const rec = latestByPurpose.get(p.code);
      return {
        purposeCode: p.code,
        title: p.title,
        description: p.description,
        requiredForCoreService: p.requiredForCoreService,
        granted: rec ? rec.granted === 1 : p.requiredForCoreService,
        lastUpdatedAt: rec ? (rec.withdrawn_at ?? rec.granted_at) : null,
      };
    });
  }

  recordConsent(
    subjectType: DataSubjectType,
    subjectId: string,
    input: {
      purposeCode: string;
      granted: boolean;
      noticeVersion?: string;
      ip?: string;
    },
  ) {
    const notice = this.getIndependentPrivacyNotice();
    const purpose = notice.purposes.find((p) => p.code === input.purposeCode);
    if (!purpose) {
      throw new BadRequestException(`Unknown consent purpose: ${input.purposeCode}`);
    }

    const now = new Date().toISOString();
    const id = `cns_${uuidv4()}`;
    this.dbService.db
      .prepare(
        `INSERT INTO dpdp_consents
           (id, subject_type, subject_id, purpose_code, notice_version, lawful_basis, granted, ip_masked, granted_at, withdrawn_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        subjectType,
        subjectId,
        input.purposeCode,
        input.noticeVersion ?? notice.noticeVersion,
        purpose.lawfulBasis,
        input.granted ? 1 : 0,
        this.maskIp(input.ip),
        now,
        input.granted ? null : now,
      );

    // Easy withdrawal triggers immediate technical stop on optional processing
    if (!input.granted && subjectType === 'DRIVER' && input.purposeCode === 'GPS_WORK_TRACKING') {
      this.dbService.db
        .prepare(
          `UPDATE drivers
           SET location_sharing_enabled = 0, is_online = 0, is_available = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(now, subjectId);
    }

    return {
      consentId: id,
      purposeCode: input.purposeCode,
      granted: input.granted,
      updatedAt: now,
      consents: this.getSubjectConsents(subjectType, subjectId),
    };
  }

  recordAgeAndParentalConsent(
    subjectType: DataSubjectType,
    subjectId: string,
    input: {
      declaredAge: number;
      guardianName?: string;
      guardianContact?: string;
      verificationRef?: string;
    },
  ) {
    if (!Number.isFinite(input.declaredAge) || input.declaredAge < 5 || input.declaredAge > 120) {
      throw new BadRequestException('Invalid age supplied.');
    }

    const isMinor = input.declaredAge < 18 ? 1 : 0;
    if (isMinor && (!input.guardianName?.trim() || !input.guardianContact?.trim())) {
      throw new BadRequestException(
        'Under DPDP Act Section 9, users under 18 require parent/guardian name and contact for verifiable consent.',
      );
    }

    const now = new Date().toISOString();
    const id = `age_${uuidv4()}`;
    const status = !isMinor
      ? 'NOT_REQUIRED'
      : input.verificationRef?.trim()
        ? 'VERIFIED'
        : 'PENDING_VERIFICATION';

    this.dbService.db
      .prepare('DELETE FROM dpdp_child_guardian_consents WHERE subject_type = ? AND subject_id = ?')
      .run(subjectType, subjectId);

    this.dbService.db
      .prepare(
        `INSERT INTO dpdp_child_guardian_consents
           (id, subject_type, subject_id, declared_age, is_minor, guardian_name, guardian_contact_masked, verifiable_consent_status, verification_ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        subjectType,
        subjectId,
        Math.floor(input.declaredAge),
        isMinor,
        input.guardianName?.trim() ?? null,
        input.guardianContact ? this.maskPhone(input.guardianContact.trim()) : null,
        status,
        input.verificationRef?.trim() ?? null,
        now,
        now,
      );

    // Automatically opt out optional promotions for minors (no behavioral tracking)
    if (isMinor) {
      this.recordConsent(subjectType, subjectId, {
        purposeCode: 'PROMOTIONS_OPTIONAL',
        granted: false,
      });
    }

    return {
      id,
      declaredAge: Math.floor(input.declaredAge),
      isMinor: isMinor === 1,
      verifiableConsentStatus: status,
      behavioralTrackingBlocked: isMinor === 1,
    };
  }

  getSubjectSummary(subjectType: DataSubjectType, subjectId: string) {
    const notice = this.getIndependentPrivacyNotice();
    const consents = this.getSubjectConsents(subjectType, subjectId);
    const retention = this.dbService.db
      .prepare('SELECT category_code, domain_name, retention_days, legal_basis FROM ict_retention_schedule ORDER BY retention_days ASC')
      .all();
    const requests = this.dbService.db
      .prepare(
        `SELECT id, request_type, details, status, resolution_notes, sla_due_at, created_at, updated_at
         FROM dpdp_rights_requests
         WHERE subject_type = ? AND subject_id = ?
         ORDER BY created_at DESC LIMIT 20`,
      )
      .all(subjectType, subjectId);

    const ageRecord = this.dbService.db
      .prepare(
        `SELECT declared_age, is_minor, guardian_name, guardian_contact_masked, verifiable_consent_status
         FROM dpdp_child_guardian_consents
         WHERE subject_type = ? AND subject_id = ?`,
      )
      .get(subjectType, subjectId) as Record<string, unknown> | undefined;

    if (subjectType === 'CUSTOMER') {
      const user = this.dbService.db
        .prepare('SELECT id, phone, full_name, email, language, account_status, created_at FROM users WHERE id = ?')
        .get(subjectId) as Record<string, unknown> | undefined;
      if (!user) throw new NotFoundException('Customer not found.');

      const ridesCount = (
        this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM trips WHERE customer_id = ?').get(subjectId) as { cnt: number }
      ).cnt;
      const savedCount = (
        this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM saved_places WHERE user_id = ?').get(subjectId) as { cnt: number }
      ).cnt;
      const paymentsCount = (
        this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM payments WHERE user_id = ?').get(subjectId) as { cnt: number }
      ).cnt;

      return {
        subjectType,
        profileSummary: {
          id: user.id,
          fullName: user.full_name ?? 'Not provided',
          phoneMasked: this.maskPhone(user.phone as string),
          emailMasked: this.maskEmail(user.email as string | null),
          accountStatus: user.account_status ?? 'ACTIVE',
          createdAt: user.created_at,
        },
        storedRecordCounts: {
          rides: ridesCount,
          savedAddresses: savedCount,
          paymentRecords: paymentsCount,
        },
        consents,
        ageAndParentalConsent: ageRecord ?? {
          declared_age: null,
          is_minor: 0,
          verifiable_consent_status: 'NOT_DECLARED',
        },
        requests,
        retentionSchedule: retention,
        privacyContact: notice.dataFiduciary,
      };
    }

    const driver = this.dbService.db
      .prepare('SELECT id, full_name, phone, email, working_city, vehicle_category, verification_status, created_at FROM drivers WHERE id = ?')
      .get(subjectId) as Record<string, unknown> | undefined;
    if (!driver) throw new NotFoundException('Captain not found.');

    const ridesCount = (
      this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM trips WHERE driver_id = ?').get(subjectId) as { cnt: number }
    ).cnt;
    const docsCount = (
      this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM driver_documents WHERE driver_id = ?').get(subjectId) as { cnt: number }
    ).cnt;

    return {
      subjectType,
      profileSummary: {
        id: driver.id,
        fullName: driver.full_name,
        phoneMasked: this.maskPhone(driver.phone as string),
        emailMasked: this.maskEmail(driver.email as string | null),
        workingCity: driver.working_city,
        vehicleCategory: driver.vehicle_category,
        verificationStatus: driver.verification_status,
        createdAt: driver.created_at,
      },
      storedRecordCounts: {
        rides: ridesCount,
        kycDocuments: docsCount,
      },
      consents,
      requests,
      retentionSchedule: retention,
      privacyContact: notice.dataFiduciary,
    };
  }

  submitRightsRequest(
    subjectType: DataSubjectType,
    subjectId: string,
    input: {
      requestType: 'ACCESS' | 'CORRECTION' | 'ERASURE' | 'PORTABILITY' | 'GRIEVANCE' | 'CONSENT_WITHDRAWAL';
      details: string;
    },
  ) {
    const allowed = new Set([
      'ACCESS',
      'CORRECTION',
      'ERASURE',
      'PORTABILITY',
      'GRIEVANCE',
      'CONSENT_WITHDRAWAL',
    ]);
    if (!allowed.has(input.requestType)) {
      throw new BadRequestException('Invalid DPDP request type.');
    }

    const now = new Date();
    const slaDueAt = new Date(now.getTime() + 7 * 86_400_000).toISOString();
    const id = `dpr_${uuidv4()}`;

    this.dbService.db
      .prepare(
        `INSERT INTO dpdp_rights_requests
           (id, subject_type, subject_id, request_type, details, status, sla_due_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`,
      )
      .run(
        id,
        subjectType,
        subjectId,
        input.requestType,
        input.details.trim(),
        slaDueAt,
        now.toISOString(),
        now.toISOString(),
      );

    return {
      requestId: id,
      requestType: input.requestType,
      status: 'OPEN',
      slaDueAt,
      createdAt: now.toISOString(),
    };
  }

  exportPersonalData(subjectType: DataSubjectType, subjectId: string) {
    const summary = this.getSubjectSummary(subjectType, subjectId);
    if (subjectType === 'CUSTOMER') {
      const places = this.dbService.db
        .prepare('SELECT label, place_type, address, created_at FROM saved_places WHERE user_id = ?')
        .all(subjectId);
      const trips = this.dbService.db
        .prepare('SELECT id, pickup_address, drop_address, vehicle_category, status, final_fare, created_at FROM trips WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(subjectId);
      return {
        exportedAt: new Date().toISOString(),
        format: 'DPDP_PORTABILITY_JSON_V1',
        ...summary,
        savedPlaces: places,
        recentTrips: trips,
      };
    }

    const docs = this.dbService.db
      .prepare('SELECT doc_type, status, expiry_date, created_at FROM driver_documents WHERE driver_id = ?')
      .all(subjectId);
    const trips = this.dbService.db
      .prepare('SELECT id, pickup_address, drop_address, vehicle_category, status, final_fare, created_at FROM trips WHERE driver_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(subjectId);
    return {
      exportedAt: new Date().toISOString(),
      format: 'DPDP_PORTABILITY_JSON_V1',
      ...summary,
      documentsMetadata: docs,
      recentTrips: trips,
    };
  }

  // ==================== ADMIN PRIVACY & INDIA COMPLIANCE ====================

  listPrivacyRequests(status?: string) {
    const rows = status
      ? this.dbService.db
          .prepare('SELECT * FROM dpdp_rights_requests WHERE status = ? ORDER BY created_at DESC LIMIT 100')
          .all(status)
      : this.dbService.db
          .prepare('SELECT * FROM dpdp_rights_requests ORDER BY created_at DESC LIMIT 100')
          .all();
    return { requests: rows };
  }

  processPrivacyRequest(
    adminId: string,
    requestId: string,
    input: { status: 'IN_PROGRESS' | 'FULFILLED' | 'REJECTED'; resolutionNotes: string },
  ) {
    const reqRow = this.dbService.db
      .prepare('SELECT * FROM dpdp_rights_requests WHERE id = ?')
      .get(requestId) as
      | {
          id: string;
          subject_type: DataSubjectType;
          subject_id: string;
          request_type: string;
          status: string;
        }
      | undefined;

    if (!reqRow) throw new NotFoundException('Privacy request not found.');

    const now = new Date().toISOString();
    let erasureDetails: Record<string, unknown> | null = null;

    if (input.status === 'FULFILLED' && reqRow.request_type === 'ERASURE') {
      if (reqRow.subject_type === 'CUSTOMER') {
        const anonPhone = `+91000${crypto.randomInt(1000000, 9999999)}`;
        this.dbService.db
          .prepare(
            `UPDATE users
             SET full_name = 'Deleted User', email = NULL, photo_url = NULL,
                 phone = ?, account_status = 'ANONYMIZED', fcm_token = NULL, updated_at = ?
             WHERE id = ?`,
          )
          .run(anonPhone, now, reqRow.subject_id);
        this.dbService.db.prepare('DELETE FROM saved_places WHERE user_id = ?').run(reqRow.subject_id);
        this.dbService.db.prepare('DELETE FROM emergency_contacts WHERE user_id = ?').run(reqRow.subject_id);
        this.dbService.db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(reqRow.subject_id);
      } else {
        this.dbService.db
          .prepare(
            `UPDATE drivers
             SET full_name = 'Deleted Captain', email = NULL, address = NULL, photo_url = NULL,
                 is_online = 0, is_available = 0, location_sharing_enabled = 0, verification_status = 'ANONYMIZED', updated_at = ?
             WHERE id = ?`,
          )
          .run(now, reqRow.subject_id);
        this.dbService.db.prepare('UPDATE driver_sessions SET revoked = 1 WHERE driver_id = ?').run(reqRow.subject_id);
      }
      erasureDetails = {
        piiAnonymized: true,
        statutoryFinancialAndAuditLedgersPreserved: true,
      };
    }

    this.dbService.db
      .prepare(
        `UPDATE dpdp_rights_requests
         SET status = ?, resolution_notes = ?, processed_by_admin_id = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(input.status, input.resolutionNotes.trim(), adminId, now, requestId);

    this.writeAdminAudit(
      adminId,
      `DPDP_REQUEST_${input.status}`,
      'DPDP_REQUEST',
      requestId,
      input.resolutionNotes.trim(),
      { requestType: reqRow.request_type, erasureDetails },
      now,
    );

    return {
      requestId,
      status: input.status,
      erasureDetails,
      updatedAt: now,
    };
  }

  createBreachIncident(
    adminId: string,
    input: {
      title: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      affectedCategories: string[];
      affectedUserCount: number;
      containmentActions?: string;
      certInReportable?: boolean;
      dpdpReportable?: boolean;
      scenarioType?: string;
    },
  ) {
    const detectedAt = new Date();
    const certInDeadline = new Date(detectedAt.getTime() + 6 * 3600_000).toISOString();
    const dpb72hDeadline = new Date(detectedAt.getTime() + 72 * 3600_000).toISOString();
    const id = `brc_${uuidv4()}`;
    const evidenceHash = crypto
      .createHash('sha256')
      .update(`${id}|${input.title}|${detectedAt.toISOString()}`)
      .digest('hex');

    this.dbService.db
      .prepare(
        `INSERT INTO data_breach_incidents
           (id, title, severity, status, affected_categories_json, affected_user_count, detected_at,
            cert_in_deadline_at, dpb_72h_deadline_at, containment_actions, evidence_hash, reported_by_admin_id,
            cert_in_reportable, dpdp_reportable, workflow_step, scenario_type, updated_at)
         VALUES (?, ?, ?, 'DETECTED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.title.trim(),
        input.severity,
        JSON.stringify(input.affectedCategories),
        input.affectedUserCount ?? 0,
        detectedAt.toISOString(),
        certInDeadline,
        dpb72hDeadline,
        input.containmentActions?.trim() ?? null,
        evidenceHash,
        adminId,
        input.certInReportable === false ? 0 : 1,
        input.dpdpReportable === false ? 0 : 1,
        input.containmentActions ? '4_CONTAINMENT_INITIATED' : '3_RECORDED',
        input.scenarioType ?? 'GENERAL_SECURITY_INCIDENT',
        detectedAt.toISOString(),
      );

    return this.dbService.db.prepare('SELECT * FROM data_breach_incidents WHERE id = ?').get(id);
  }

  updateBreachIncident(
    adminId: string,
    id: string,
    input: {
      status?: string;
      certInRef?: string;
      markCertInReported?: boolean;
      markDpbInitialNotified?: boolean;
      markDpbDetailedSubmitted?: boolean;
      markAffectedUsersNotified?: boolean;
      containmentActions?: string;
      correctiveMeasures?: string;
      workflowStep?: string;
      finalReportSummary?: string;
      revokeAllActiveSessions?: boolean;
    },
  ) {
    const existing = this.dbService.db
      .prepare('SELECT * FROM data_breach_incidents WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new NotFoundException('Breach incident not found.');

    const now = new Date().toISOString();
    if (input.revokeAllActiveSessions) {
      this.dbService.db.prepare('UPDATE sessions SET revoked = 1').run();
      this.dbService.db.prepare('UPDATE driver_sessions SET revoked = 1').run();
      this.dbService.db
        .prepare('UPDATE admin_sessions SET revoked = 1 WHERE admin_id != ?')
        .run(adminId);
    }

    this.dbService.db
      .prepare(
        `UPDATE data_breach_incidents
         SET status = ?,
             cert_in_ref = COALESCE(?, cert_in_ref),
             cert_in_reported_at = CASE WHEN ? = 1 THEN COALESCE(cert_in_reported_at, ?) ELSE cert_in_reported_at END,
             dpb_initial_notified_at = CASE WHEN ? = 1 THEN COALESCE(dpb_initial_notified_at, ?) ELSE dpb_initial_notified_at END,
             dpb_detailed_submitted_at = CASE WHEN ? = 1 THEN COALESCE(dpb_detailed_submitted_at, ?) ELSE dpb_detailed_submitted_at END,
             affected_users_notified_at = CASE WHEN ? = 1 THEN COALESCE(affected_users_notified_at, ?) ELSE affected_users_notified_at END,
             containment_actions = COALESCE(?, containment_actions),
             corrective_measures = COALESCE(?, corrective_measures),
             workflow_step = COALESCE(?, workflow_step),
             final_report_summary = COALESCE(?, final_report_summary),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.status ?? (existing.status as string),
        input.certInRef ?? null,
        input.markCertInReported ? 1 : 0,
        now,
        input.markDpbInitialNotified ? 1 : 0,
        now,
        input.markDpbDetailedSubmitted ? 1 : 0,
        now,
        input.markAffectedUsersNotified ? 1 : 0,
        now,
        input.containmentActions ?? null,
        input.correctiveMeasures ?? null,
        input.workflowStep ?? null,
        input.finalReportSummary ?? null,
        now,
        id,
      );

    this.writeAdminAudit(
      adminId,
      'BREACH_INCIDENT_UPDATED',
      'BREACH',
      id,
      input.correctiveMeasures ?? 'Breach workflow updated',
      input,
      now,
    );

    return this.dbService.db.prepare('SELECT * FROM data_breach_incidents WHERE id = ?').get(id);
  }

  private queryNtpServer(host: string, timeoutMs = 1500): Promise<{ offsetMs: number; stratum: string }> {
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket('udp4');
      const packet = Buffer.alloc(48);
      packet[0] = 0x1b; // NTP v3, client mode
      const t1 = Date.now();

      const timer = setTimeout(() => {
        socket.close();
        reject(new Error(`NTP timeout from ${host}`));
      }, timeoutMs);

      socket.on('error', (err) => {
        clearTimeout(timer);
        socket.close();
        reject(err);
      });

      socket.on('message', (msg) => {
        const t4 = Date.now();
        clearTimeout(timer);
        socket.close();
        if (msg.length < 48) {
          reject(new Error('Invalid NTP packet'));
          return;
        }
        const stratumByte = msg[1];
        const sec = msg.readUInt32BE(40) - 2208988800;
        const frac = msg.readUInt32BE(44) / 0x100000000;
        const serverMs = (sec + frac) * 1000;
        const rtt = t4 - t1;
        const offsetMs = Math.round((serverMs - (t1 + rtt / 2)) * 100) / 100;
        resolve({ offsetMs, stratum: `Stratum ${stratumByte}` });
      });

      socket.send(packet, 0, packet.length, 123, host);
    });
  }

  async verifyNtpClockSync() {
    const candidates = ['time.nplindia.org', 'time.google.com', 'pool.ntp.org'];
    let usedServer = 'time.nplindia.org';
    let offsetMs = 0;
    let stratum = 'UNREACHABLE';
    let status = 'UNREACHABLE_OFFLINE';

    for (const host of candidates) {
      try {
        const res = await this.queryNtpServer(host, 1200);
        usedServer = host;
        offsetMs = res.offsetMs;
        stratum = res.stratum;
        status = Math.abs(offsetMs) <= 1000 ? 'SYNC_OK' : 'DRIFT_WARNING';
        break;
      } catch {
        // try next NIC/NPL/public NTP source
      }
    }

    const id = `ntp_${uuidv4()}`;
    const checkedAt = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO ntp_sync_checks (id, ntp_server, offset_ms, stratum, status, checked_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, usedServer, offsetMs, stratum, status, checkedAt);

    return { id, ntpServer: usedServer, offsetMs, stratum, status, checkedAt };
  }

  updateLegalRegisterItem(
    adminId: string,
    id: string,
    input: { implementationStatus: string; testingEvidence?: string },
  ) {
    const now = new Date().toISOString();
    const res = this.dbService.db
      .prepare(
        `UPDATE legal_compliance_register
         SET implementation_status = ?, testing_evidence = COALESCE(?, testing_evidence), updated_at = ?
         WHERE id = ?`,
      )
      .run(input.implementationStatus, input.testingEvidence ?? null, now, id);
    if (res.changes === 0) throw new NotFoundException('Legal register item not found.');

    this.writeAdminAudit(
      adminId,
      'LEGAL_REGISTER_UPDATED',
      'COMPLIANCE_REGISTER',
      id,
      input.testingEvidence ?? 'Legal register status updated',
      input,
      now,
    );

    return this.dbService.db.prepare('SELECT * FROM legal_compliance_register WHERE id = ?').get(id);
  }

  private writeAdminAudit(
    adminId: string,
    action: string,
    targetType: string,
    targetId: string,
    reason: string,
    changes: unknown,
    createdAt: string,
  ): void {
    const admin = this.dbService.db
      .prepare('SELECT email, role FROM admins WHERE id = ?')
      .get(adminId) as { email: string; role: string } | undefined;

    this.dbService.db
      .prepare(
        `INSERT INTO admin_audit_logs
           (id, admin_id, admin_email, admin_role, action, target_type, target_id, reason, changes_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uuidv4(),
        adminId,
        admin?.email ?? 'compliance@rids.in',
        admin?.role ?? 'COMPLIANCE_OFFICER',
        action,
        targetType,
        targetId,
        reason,
        JSON.stringify(changes),
        createdAt,
      );
  }

  runRetentionSweep(executedBy: string) {
    const now = new Date();
    const authCutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const gpsCutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString();

    const otpDel = this.dbService.db
      .prepare('DELETE FROM otp_challenges WHERE expires_at < ? OR (consumed = 1 AND created_at < ?)')
      .run(now.toISOString(), authCutoff);

    const sessDel = this.dbService.db
      .prepare('DELETE FROM sessions WHERE expires_at < ?')
      .run(authCutoff);

    const drvSessDel = this.dbService.db
      .prepare('DELETE FROM driver_sessions WHERE expires_at < ?')
      .run(authCutoff);

    // Anonymize exact coordinates on historical completed/cancelled trips older than 90 days
    // while keeping financial totals & statutory records intact!
    const gpsUpd = this.dbService.db
      .prepare(
        `UPDATE trips
         SET pickup_lat = 0, pickup_lng = 0, drop_lat = 0, drop_lng = 0
         WHERE status IN ('TRIP_COMPLETED', 'TRIP_CANCELLED')
           AND created_at < ?
           AND (pickup_lat != 0 OR drop_lat != 0)`,
      )
      .run(gpsCutoff);

    const legalHoldsPreserved = (
      this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM payments').get() as { cnt: number }
    ).cnt;

    const runId = `ret_${uuidv4()}`;
    this.dbService.db
      .prepare(
        `INSERT INTO retention_job_runs
           (id, expired_otp_deleted, expired_sessions_deleted, gps_anonymized, legal_holds_preserved, executed_by, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        runId,
        Number(otpDel.changes),
        Number(sessDel.changes) + Number(drvSessDel.changes),
        Number(gpsUpd.changes),
        legalHoldsPreserved,
        executedBy,
        now.toISOString(),
      );

    this.writeAdminAudit(
      executedBy,
      'RETENTION_SWEEP_EXECUTED',
      'RETENTION_POLICY',
      runId,
      'Automated DPDP & statutory retention sweep',
      {
        expiredOtpDeleted: otpDel.changes,
        expiredSessionsDeleted: Number(sessDel.changes) + Number(drvSessDel.changes),
        gpsAnonymized: gpsUpd.changes,
        legalHoldsPreserved,
      },
      now.toISOString(),
    );

    return this.dbService.db.prepare('SELECT * FROM retention_job_runs WHERE id = ?').get(runId);
  }

  updateAuditFinding(
    adminId: string,
    id: string,
    input: { status: string; remediation?: string },
  ) {
    const now = new Date().toISOString();
    const res = this.dbService.db
      .prepare(
        `UPDATE security_audit_findings
         SET status = ?, remediation = COALESCE(?, remediation), updated_at = ?
         WHERE id = ?`,
      )
      .run(input.status, input.remediation ?? null, now, id);
    if (res.changes === 0) throw new NotFoundException('Audit finding not found.');
    this.writeAdminAudit(adminId, 'AUDIT_FINDING_UPDATED', 'SECURITY_FINDING', id, input.status, input, now);
    return this.dbService.db.prepare('SELECT * FROM security_audit_findings WHERE id = ?').get(id);
  }

  listPublicComplianceDocuments() {
    return this.dbService.db
      .prepare('SELECT doc_code, title, version, effective_date, approval_status, review_schedule FROM compliance_documents ORDER BY id ASC')
      .all();
  }

  getAdminComplianceOverview() {
    const requests = this.dbService.db
      .prepare('SELECT * FROM dpdp_rights_requests ORDER BY created_at DESC LIMIT 50')
      .all();
    const pendingDeletions = this.dbService.db
      .prepare("SELECT * FROM dpdp_rights_requests WHERE request_type = 'ERASURE' AND status != 'FULFILLED' ORDER BY created_at DESC")
      .all();
    const consentStats = this.dbService.db
      .prepare(
        `SELECT purpose_code,
                SUM(CASE WHEN granted = 1 THEN 1 ELSE 0 END) as granted_count,
                SUM(CASE WHEN granted = 0 THEN 1 ELSE 0 END) as withdrawn_count
         FROM dpdp_consents
         GROUP BY purpose_code`,
      )
      .all();
    const breaches = this.dbService.db
      .prepare('SELECT * FROM data_breach_incidents ORDER BY detected_at DESC LIMIT 25')
      .all();
    const retentionSchedule = this.dbService.db
      .prepare('SELECT * FROM ict_retention_schedule ORDER BY retention_days ASC')
      .all();
    const processors = this.dbService.db
      .prepare('SELECT * FROM data_processors_inventory ORDER BY vendor_name ASC')
      .all();
    const legalRegister = this.dbService.db
      .prepare('SELECT * FROM legal_compliance_register ORDER BY id ASC')
      .all();
    const childConsents = this.dbService.db
      .prepare('SELECT * FROM dpdp_child_guardian_consents ORDER BY updated_at DESC LIMIT 25')
      .all();
    const ntpChecks = this.dbService.db
      .prepare('SELECT * FROM ntp_sync_checks ORDER BY checked_at DESC LIMIT 5')
      .all();
    const recentAudits = this.dbService.db
      .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 15')
      .all();
    const documents = this.dbService.db
      .prepare('SELECT * FROM compliance_documents ORDER BY doc_code ASC')
      .all();
    const auditFindings = this.dbService.db
      .prepare('SELECT * FROM security_audit_findings ORDER BY id ASC')
      .all();
    const evidenceRegister = this.dbService.db
      .prepare('SELECT * FROM compliance_evidence_register ORDER BY id ASC')
      .all();
    const retentionJobRuns = this.dbService.db
      .prepare('SELECT * FROM retention_job_runs ORDER BY executed_at DESC LIMIT 10')
      .all();

    return {
      summary: {
        totalPrivacyRequests: requests.length,
        openPrivacyRequests: requests.filter((r: any) => r.status === 'OPEN').length,
        pendingDeletionRequests: pendingDeletions.length,
        openBreachIncidents: breaches.filter((b: any) => b.status !== 'RESOLVED').length,
        openCriticalHighFindings: auditFindings.filter(
          (f: any) =>
            ['OPEN', 'PENDING'].includes(String(f.status)) &&
            ['CRITICAL', 'HIGH'].includes(String(f.severity)),
        ).length,
        certInIctRetentionDays: 180,
        dpdpRule6SecurityLogDays: 365,
        minorGuardianPending: childConsents.filter(
          (c: any) => c.is_minor === 1 && c.verifiable_consent_status !== 'VERIFIED',
        ).length,
      },
      privacyContact: this.getIndependentPrivacyNotice().dataFiduciary,
      encryptionAndBackupStatus: {
        fieldEncryption: 'AES-256-GCM Envelope + HMAC-SHA256 Blind Index',
        transportEncryption: 'TLS 1.2+/1.3 + Helmet HSTS',
        cluster2SecurityDbConfigured: Boolean((process.env.SECURITY_MONGODB_URI ?? '').trim()),
        cluster1PrimaryDbConfigured: Boolean((process.env.USER_MONGODB_URI ?? '').trim()),
        backupPolicy: 'Atlas PITR & Encrypted Snapshot Procedures Documented',
      },
      requests,
      pendingDeletions,
      consentStats,
      breaches,
      retentionSchedule,
      retentionJobRuns,
      processors,
      legalRegister,
      documents,
      auditFindings,
      evidenceRegister,
      childConsents,
      ntpChecks,
      recentAudits,
    };
  }
}
