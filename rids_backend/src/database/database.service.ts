import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadConfig } from '../config/env';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  public readonly db: DatabaseSync;

  constructor() {
    const config = loadConfig();
    const dbPath = config.databasePath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initializeSchema();
    this.migrateColumns();
    this.seedOffers();
    this.seedSubscriptionPlans();
    this.seedAdminData();
    this.seedIndiaComplianceData();
  }

  onModuleInit(): void {
    // Schema and seeds initialized in constructor for deterministic DI availability
  }

  onModuleDestroy(): void {
    this.db.close();
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        phone TEXT UNIQUE NOT NULL,
        full_name TEXT,
        email TEXT,
        photo_url TEXT,
        terms_accepted INTEGER NOT NULL DEFAULT 0,
        language TEXT NOT NULL DEFAULT 'en',
        referral_code TEXT UNIQUE NOT NULL,
        referred_by_user_id TEXT,
        fcm_token TEXT,
        is_profile_complete INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS otp_challenges (
        id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at TEXT NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        refresh_token_hash TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS saved_places (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        label TEXT NOT NULL,
        place_type TEXT NOT NULL,
        address TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        place_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS emergency_contacts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        relationship TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        photo_url TEXT,
        rating REAL NOT NULL DEFAULT 5.0,
        rating_count INTEGER NOT NULL DEFAULT 0,
        vehicle_category TEXT NOT NULL,
        vehicle_model TEXT NOT NULL,
        vehicle_color TEXT NOT NULL,
        registration_number TEXT NOT NULL,
        is_online INTEGER NOT NULL DEFAULT 0,
        is_available INTEGER NOT NULL DEFAULT 0,
        location_sharing_enabled INTEGER NOT NULL DEFAULT 0,
        verified INTEGER NOT NULL DEFAULT 1,
        current_lat REAL,
        current_lng REAL,
        heading REAL DEFAULT 0,
        last_location_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY,
        booking_code TEXT UNIQUE NOT NULL,
        customer_id TEXT NOT NULL,
        driver_id TEXT,
        vehicle_category TEXT NOT NULL,
        status TEXT NOT NULL,
        pickup_address TEXT NOT NULL,
        pickup_lat REAL NOT NULL,
        pickup_lng REAL NOT NULL,
        drop_address TEXT NOT NULL,
        drop_lat REAL NOT NULL,
        drop_lng REAL NOT NULL,
        distance_km REAL NOT NULL,
        duration_min INTEGER NOT NULL,
        base_fare REAL NOT NULL,
        distance_fare REAL NOT NULL,
        time_fare REAL NOT NULL,
        taxes REAL NOT NULL,
        discount_amount REAL NOT NULL DEFAULT 0,
        coupon_code TEXT,
        estimated_fare REAL NOT NULL,
        final_fare REAL,
        payment_method TEXT NOT NULL,
        payment_status TEXT NOT NULL,
        start_otp TEXT NOT NULL,
        share_token TEXT UNIQUE NOT NULL,
        cancellation_reason TEXT,
        cancelled_by TEXT,
        idempotency_key TEXT UNIQUE,
        eta_minutes INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        cancelled_at TEXT,
        FOREIGN KEY(customer_id) REFERENCES users(id),
        FOREIGN KEY(driver_id) REFERENCES drivers(id)
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        trip_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        method TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_order_id TEXT,
        provider_payment_id TEXT,
        status TEXT NOT NULL,
        failure_reason TEXT,
        refund_id TEXT,
        refund_status TEXT,
        receipt_number TEXT UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(trip_id) REFERENCES trips(id),
        FOREIGN KEY(user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS coupons (
        code TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        discount_type TEXT NOT NULL,
        discount_value REAL NOT NULL,
        max_discount REAL NOT NULL,
        min_booking_amount REAL NOT NULL DEFAULT 0,
        vehicle_categories TEXT,
        expires_at TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        max_uses_per_user INTEGER NOT NULL DEFAULT 3
      );

      CREATE TABLE IF NOT EXISTS coupon_redemptions (
        id TEXT PRIMARY KEY,
        coupon_code TEXT NOT NULL,
        user_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        discount_amount REAL NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS referral_rewards (
        id TEXT PRIMARY KEY,
        referrer_user_id TEXT NOT NULL,
        referred_user_id TEXT NOT NULL,
        reward_amount REAL NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ratings (
        id TEXT PRIMARY KEY,
        trip_id TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL,
        driver_id TEXT,
        stars INTEGER NOT NULL,
        feedback_tags TEXT,
        review_text TEXT,
        safety_feedback TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(trip_id) REFERENCES trips(id),
        FOREIGN KEY(user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS support_tickets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        trip_id TEXT,
        category TEXT NOT NULL,
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS sos_alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        trip_id TEXT,
        lat REAL,
        lng REAL,
        notes TEXT,
        dispatched_to TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        type TEXT NOT NULL,
        data_json TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS trip_messages (
        id TEXT PRIMARY KEY,
        trip_id TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_sessions (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        refresh_token_hash TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_documents (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        doc_number TEXT NOT NULL,
        doc_url TEXT,
        expiry_date TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING',
        rejection_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(driver_id, doc_type),
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_auto_accept_prefs (
        driver_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        min_trip_km REAL NOT NULL DEFAULT 0,
        max_trip_km REAL NOT NULL DEFAULT 100,
        min_fare REAL NOT NULL DEFAULT 0,
        max_pickup_km REAL NOT NULL DEFAULT 5,
        preferred_pickup_area TEXT,
        preferred_drop_area TEXT,
        vehicle_categories TEXT,
        preferred_working_zone TEXT,
        consent_accepted_at TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_request_rejections (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(driver_id, trip_id),
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE,
        FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_wallet_txns (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        trip_id TEXT,
        subscription_id TEXT,
        txn_type TEXT NOT NULL,
        direction TEXT NOT NULL,
        amount REAL NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'COMPLETED',
        created_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS subscription_plans (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price_inr REAL NOT NULL,
        duration_days INTEGER NOT NULL,
        platform_fee_percent REAL NOT NULL,
        features_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS driver_subscriptions (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        plan_code TEXT NOT NULL,
        amount_inr REAL NOT NULL,
        status TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        provider_order_id TEXT,
        provider_payment_id TEXT,
        consent_accepted INTEGER NOT NULL DEFAULT 0,
        starts_at TEXT,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE,
        FOREIGN KEY(plan_code) REFERENCES subscription_plans(code)
      );

      CREATE TABLE IF NOT EXISTS driver_notifications (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        type TEXT NOT NULL,
        data_json TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS driver_support_tickets (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        trip_id TEXT,
        category TEXT NOT NULL,
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        evidence_url TEXT,
        status TEXT NOT NULL DEFAULT 'OPEN',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL,
        permissions_json TEXT NOT NULL,
        assigned_city TEXT,
        mfa_enabled INTEGER NOT NULL DEFAULT 0,
        mfa_secret TEXT,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        refresh_token_hash TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(admin_id) REFERENCES admins(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS admin_login_history (
        id TEXT PRIMARY KEY,
        admin_id TEXT,
        email TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        status TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_password_resets (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY(admin_id) REFERENCES admins(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        admin_email TEXT NOT NULL,
        admin_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        reason TEXT,
        changes_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fare_configs (
        id TEXT PRIMARY KEY,
        city TEXT NOT NULL,
        vehicle_category TEXT NOT NULL,
        base_fare REAL NOT NULL,
        per_km REAL NOT NULL,
        per_min REAL NOT NULL,
        min_fare REAL NOT NULL,
        waiting_fee REAL NOT NULL DEFAULT 2,
        cancellation_fee REAL NOT NULL DEFAULT 25,
        night_charge_percent REAL NOT NULL DEFAULT 20,
        peak_multiplier REAL NOT NULL DEFAULT 1.0,
        tax_percent REAL NOT NULL DEFAULT 5,
        customer_discount_percent REAL NOT NULL DEFAULT 0,
        platform_fee_percent REAL NOT NULL DEFAULT 15,
        version INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1,
        updated_by_admin_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cities (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        city TEXT UNIQUE NOT NULL,
        service_zones_json TEXT NOT NULL,
        pin_codes TEXT NOT NULL,
        boundaries_json TEXT,
        available_categories_json TEXT NOT NULL,
        operating_status TEXT NOT NULL DEFAULT 'PAUSED',
        regulatory_verified INTEGER NOT NULL DEFAULT 0,
        licence_number TEXT,
        support_phone TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS driver_payouts (
        id TEXT PRIMARY KEY,
        driver_id TEXT NOT NULL,
        amount REAL NOT NULL,
        payout_ref TEXT NOT NULL,
        bank_verified INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'PENDING',
        dual_approval_required INTEGER NOT NULL DEFAULT 0,
        approved_by_admin_id TEXT,
        dual_approved_by_admin_id TEXT,
        failure_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(driver_id) REFERENCES drivers(id)
      );

      CREATE TABLE IF NOT EXISTS compliance_records (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        city TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        licence_number TEXT,
        grant_date TEXT,
        expiry_date TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING',
        notes TEXT,
        updated_by_admin_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_by_admin_id TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_announcements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        target_audience TEXT NOT NULL,
        target_city TEXT,
        target_category TEXT,
        channel TEXT NOT NULL,
        scheduled_at TEXT,
        sent_at TEXT,
        created_by_admin_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dpdp_consents (
        id TEXT PRIMARY KEY,
        subject_type TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        purpose_code TEXT NOT NULL,
        notice_version TEXT NOT NULL,
        lawful_basis TEXT NOT NULL DEFAULT 'CONSENT',
        granted INTEGER NOT NULL DEFAULT 1,
        ip_masked TEXT,
        granted_at TEXT NOT NULL,
        withdrawn_at TEXT
      );

      CREATE TABLE IF NOT EXISTS dpdp_rights_requests (
        id TEXT PRIMARY KEY,
        subject_type TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        request_type TEXT NOT NULL,
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        resolution_notes TEXT,
        processed_by_admin_id TEXT,
        sla_due_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dpdp_child_guardian_consents (
        id TEXT PRIMARY KEY,
        subject_type TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        declared_age INTEGER NOT NULL,
        is_minor INTEGER NOT NULL DEFAULT 0,
        guardian_name TEXT,
        guardian_contact_masked TEXT,
        verifiable_consent_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
        verification_ref TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_breach_incidents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        severity TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'DETECTED',
        affected_categories_json TEXT NOT NULL,
        affected_user_count INTEGER NOT NULL DEFAULT 0,
        detected_at TEXT NOT NULL,
        cert_in_deadline_at TEXT NOT NULL,
        cert_in_reported_at TEXT,
        cert_in_ref TEXT,
        dpb_initial_notified_at TEXT,
        dpb_72h_deadline_at TEXT NOT NULL,
        dpb_detailed_submitted_at TEXT,
        affected_users_notified_at TEXT,
        containment_actions TEXT,
        corrective_measures TEXT,
        evidence_hash TEXT NOT NULL,
        reported_by_admin_id TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ict_retention_schedule (
        category_code TEXT PRIMARY KEY,
        domain_name TEXT NOT NULL,
        retention_days INTEGER NOT NULL,
        legal_basis TEXT NOT NULL,
        disposal_method TEXT NOT NULL,
        legal_hold_prevents_early_erasure INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_processors_inventory (
        id TEXT PRIMARY KEY,
        vendor_name TEXT NOT NULL,
        service_purpose TEXT NOT NULL,
        data_categories_json TEXT NOT NULL,
        processing_region TEXT NOT NULL,
        dpa_status TEXT NOT NULL,
        security_review_status TEXT NOT NULL,
        last_reviewed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS legal_compliance_register (
        id TEXT PRIMARY KEY,
        law_name TEXT NOT NULL,
        section_or_rule TEXT NOT NULL,
        commencement_date TEXT NOT NULL,
        applicable_system TEXT NOT NULL,
        required_control TEXT NOT NULL,
        responsible_officer TEXT NOT NULL,
        implementation_status TEXT NOT NULL,
        testing_evidence TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ntp_sync_checks (
        id TEXT PRIMARY KEY,
        ntp_server TEXT NOT NULL,
        offset_ms REAL NOT NULL,
        stratum TEXT NOT NULL,
        status TEXT NOT NULL,
        checked_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS compliance_documents (
        id TEXT PRIMARY KEY,
        doc_code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        version TEXT NOT NULL,
        effective_date TEXT NOT NULL,
        responsible_dept TEXT NOT NULL,
        approval_status TEXT NOT NULL DEFAULT 'DRAFT_LEGAL_REVIEW_PENDING',
        review_schedule TEXT NOT NULL,
        file_path TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS security_audit_findings (
        id TEXT PRIMARY KEY,
        severity TEXT NOT NULL,
        component TEXT NOT NULL,
        observation TEXT NOT NULL,
        remediation TEXT NOT NULL,
        owner TEXT NOT NULL,
        deadline TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS compliance_evidence_register (
        id TEXT PRIMARY KEY,
        requirement TEXT NOT NULL,
        legal_reference TEXT NOT NULL,
        technical_implementation TEXT NOT NULL,
        test_evidence TEXT NOT NULL,
        responsible_person TEXT NOT NULL,
        implementation_date TEXT NOT NULL,
        review_status TEXT NOT NULL DEFAULT 'TESTED_LEGAL_REVIEW_PENDING'
      );

      CREATE TABLE IF NOT EXISTS retention_job_runs (
        id TEXT PRIMARY KEY,
        expired_otp_deleted INTEGER NOT NULL DEFAULT 0,
        expired_sessions_deleted INTEGER NOT NULL DEFAULT 0,
        gps_anonymized INTEGER NOT NULL DEFAULT 0,
        legal_holds_preserved INTEGER NOT NULL DEFAULT 0,
        executed_by TEXT NOT NULL,
        executed_at TEXT NOT NULL
      );
    `);
  }

  private seedIndiaComplianceData(): void {
    const now = new Date().toISOString();
    const retCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM ict_retention_schedule').get() as {
        cnt: number;
      }
    ).cnt;

    if (retCount === 0) {
      const insRet = this.db.prepare(`
        INSERT INTO ict_retention_schedule
          (category_code, domain_name, retention_days, legal_basis, disposal_method, legal_hold_prevents_early_erasure, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
      `);
      insRet.run('ACCOUNT_INFO', 'Customer & Captain Account Profiles', 1095, 'DPDP Act Sec 8(7) — Purpose + 3y inactivity limit', 'AES Key Destruction + Anonymization', 0, now);
      insRet.run('GPS_HISTORY', 'High-Frequency GPS & Trip Route Coordinates', 90, 'DPDP Data Minimization + Active Trip Safety', 'Automated TTL Purge / Anonymization', 0, now);
      insRet.run('RIDE_RECORDS', 'Trip Bookings, Cancellations & Invoices', 1095, 'Motor Vehicles Aggregator Guidelines + Consumer Redressal', 'Pseudonymize PII after 3y', 1, now);
      insRet.run('FINANCIAL_INFO', 'Payments, Wallet Ledger, GST & Payouts', 2920, 'Income Tax Act / GST Rules (8 Years Mandatory Retention)', 'Immutable Archive (Non-Erasable by User Deletion)', 1, now);
      insRet.run('IDENTITY_DOCS', 'Driver DL, RC, Insurance & Verification Refs', 1095, 'Motor Vehicles Act + Post-Offboarding Hold', 'Signed-URL Revoke + Secure Object Erase', 1, now);
      insRet.run('AUTH_SESSIONS', 'JWT Refresh Hashes, OTP Challenges & Sessions', 30, 'Security Minimization & Session Hygiene', 'Redis/Mongo TTL Auto-Expiry', 0, now);
      insRet.run('SECURITY_LOGS', 'DPDP Rule 6 Security Safeguard & Access Logs', 365, 'DPDP Rules 2025 (Rule 6 — 1 Year Retention upon commencement)', 'Append-Only Encrypted WORM Archive', 1, now);
      insRet.run('AUDIT_TRAILS', 'CERT-In ICT Logs & Admin Audit Trails', 180, 'CERT-In Directions 28-Apr-2022 (Rolling 180 Days in India)', 'Append-Only SHA-256 Hash-Chained Store', 1, now);
    }

    const procCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM data_processors_inventory').get() as {
        cnt: number;
      }
    ).cnt;
    if (procCount === 0) {
      const insProc = this.db.prepare(`
        INSERT INTO data_processors_inventory
          (id, vendor_name, service_purpose, data_categories_json, processing_region, dpa_status, security_review_status, last_reviewed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insProc.run('proc_openwa', 'OpenWA-OTP (WhatsApp OTP Gateway)', 'WhatsApp OTP Verification Delivery', '["Phone Number","OTP Message"]', 'Self-Hosted / India (IN)', 'PENDING_LEGAL_SIGN_OFF', 'CONFIGURED', now);
      insProc.run('proc_razorpay', 'Razorpay / Cashfree Sandbox', 'UPI & Card Payment Processing', '["Payment Ref","Order Amount","User ID"]', 'India (IN)', 'STANDARD_TOS_ACTIVE', 'WEBHOOK_HMAC_VERIFIED', now);
      insProc.run('proc_gmaps', 'Google Maps Platform', 'Routing, Geocoding & Live Map Display', '["Trip Coordinates","Address Queries"]', 'Global / Multi-Region', 'DPA_REQUIRED', 'KEY_RESTRICTION_PENDING', now);
      insProc.run('proc_fcm', 'Firebase Cloud Messaging', 'Ride Status & Safety Push Alerts', '["FCM Device Token","Notification Payload"]', 'Global / India Relay', 'DPA_REQUIRED', 'CONFIGURED', now);
      insProc.run('proc_atlas', 'MongoDB Atlas (ap-south-1)', 'Isolated Captain, User & Security Databases', '["Encrypted Profiles","Encrypted Docs","Security Logs"]', 'India (Mumbai ap-south-1)', 'DPA_PENDING_EXECUTION', 'TLS_AND_CSFLE_ENABLED', now);
    }

    const regCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM legal_compliance_register').get() as {
        cnt: number;
      }
    ).cnt;
    if (regCount === 0) {
      const insReg = this.db.prepare(`
        INSERT INTO legal_compliance_register
          (id, law_name, section_or_rule, commencement_date, applicable_system, required_control, responsible_officer, implementation_status, testing_evidence, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insReg.run('reg_dpdp_5_6', 'Digital Personal Data Protection Act, 2023', 'Sections 5 & 6 (Notice, Purpose & Free Consent Withdrawal)', 'Phased commencement per GoI notifications', 'Customer App, Captain App, Backend', 'Independent privacy notice + 1-tap consent grant/withdrawal API & UI', 'Data Protection Officer (Designate)', 'TESTED', 'API & Flutter UI automated verification', now);
      insReg.run('reg_dpdp_8', 'Digital Personal Data Protection Rules, 2025', 'Rule 6 (Reasonable Security Safeguards & 1-Year Log Retention)', 'Staged Rule commencement schedule', 'Backend, MongoDB Atlas, Admin', 'AES-256-GCM KMS encryption, RBAC, masking, 365-day log schedule', 'CISO / Security Lead', 'TESTED', 'security-hardening & user-platform test suites', now);
      insReg.run('reg_dpdp_8_breach', 'Digital Personal Data Protection Rules, 2025', 'Personal Data Breach Notification (Without Delay + 72h Detail)', 'Staged Rule commencement schedule', 'Backend, Admin Panel', 'Breach tracker with 72h DPB countdown, containment & user alert log', 'Incident Response Lead', 'TESTED', 'india-compliance integration tests', now);
      insReg.run('reg_dpdp_9', 'Digital Personal Data Protection Act, 2023', 'Section 9 (Verifiable Parental Consent for Children Under 18)', 'Phased commencement per GoI notifications', 'Customer App, Backend', 'Age-gate & verifiable guardian consent workflow (no behavioral tracking)', 'DPO & Legal Counsel', 'LEGAL_REVIEW_PENDING', 'Onboarding age-check API implemented; legal verification pending', now);
      insReg.run('reg_dpdp_11_13', 'Digital Personal Data Protection Act, 2023', 'Sections 11–13 (Access, Correction, Erasure & Grievance Redressal)', 'Phased commencement per GoI notifications', 'Customer App, Captain App, Admin, Backend', 'Self-service DPDP Rights Dashboard + Admin SLA queue', 'Grievance Officer', 'TESTED', 'Verified PII anonymization preserving statutory financial holds', now);
      insReg.run('reg_certin_6h', 'CERT-In Directions dated 28 April 2022', 'Para (iv) & Annexure I (6-Hour Cyber Incident Reporting)', 'In force (27 June 2022)', 'Backend, Admin Panel', '6-hour incident SLA timer, PoC register & evidence hash preservation', 'CERT-In Point of Contact', 'TESTED', 'Incident lifecycle tested; PoC details require production org update', now);
      insReg.run('reg_certin_logs', 'CERT-In Directions dated 28 April 2022', 'Para (ii) & (v) (NTP NIC/NPL Time Sync & 180-Day India ICT Logs)', 'In force (27 June 2022)', 'Backend, Infrastructure', '180-day ICT log schedule in India + live NTP offset check endpoint', 'Platform Infrastructure Lead', 'IMPLEMENTED', 'Live NTP check built; host-level chrony/NIC peering for prod launch', now);
      insReg.run('reg_mv_agg', 'Motor Vehicles Act & Aggregator Guidelines', 'Driver KYC, Insurance, Fitness, City Licence Verification', 'Applicable State Notifications', 'Captain App, Backend, Admin', 'Document expiry gating & per-city regulatory approval toggle', 'Compliance Officer', 'TESTED', 'City/driver verification gates covered in admin & driver E2E tests', now);
    }

    const docCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM compliance_documents').get() as { cnt: number }
    ).cnt;
    if (docCount === 0) {
      const insDoc = this.db.prepare(`
        INSERT INTO compliance_documents
          (id, doc_code, title, version, effective_date, responsible_dept, approval_status, review_schedule, file_path, updated_at)
        VALUES (?, ?, ?, '1.0-DRAFT', 'Pending Legal Counsel Sign-Off', ?, 'DRAFT_LEGAL_REVIEW_PENDING', ?, ?, ?)
      `);
      insDoc.run('doc_pp', 'RIDS-LEG-001', 'Privacy Policy & Independent Notices', 'Privacy & Legal Office', 'Semi-annual', 'legal_and_compliance/01_PRIVACY_POLICY_AND_NOTICES.md', now);
      insDoc.run('doc_ct', 'RIDS-LEG-002', 'Customer Terms and Conditions', 'Legal & Consumer Ops', 'Semi-annual', 'legal_and_compliance/02_CUSTOMER_TERMS_AND_CONDITIONS.md', now);
      insDoc.run('doc_ca', 'RIDS-LEG-003', 'Captain / Driver Partner Agreement', 'Captain Ops & Legal', 'Semi-annual', 'legal_and_compliance/03_CAPTAIN_DRIVER_AGREEMENT.md', now);
      insDoc.run('doc_dpa', 'RIDS-LEG-004', 'Master DPA & 6 Vendor Schedules', 'Privacy & Vendor Governance', 'Annual', 'legal_and_compliance/04_DATA_PROCESSING_AGREEMENTS.md', now);
      insDoc.run('doc_ret', 'RIDS-POL-005', 'Data Retention Policy', 'Data Governance', 'Annual', 'legal_and_compliance/05_DATA_RETENTION_POLICY.md', now);
      insDoc.run('doc_isec', 'RIDS-POL-006', 'Information Security Policy', 'InfoSec & Architecture', 'Semi-annual', 'legal_and_compliance/06_INFORMATION_SECURITY_POLICY.md', now);
      insDoc.run('doc_irp', 'RIDS-POL-007', 'Incident Response Policy (15-Step)', 'SOC & Privacy Office', 'Quarterly', 'legal_and_compliance/07_INCIDENT_RESPONSE_POLICY.md', now);
      insDoc.run('doc_certin', 'RIDS-SOP-009', 'CERT-In 6-Hour Reporting Procedure', 'SOC / CERT-In PoC', 'Quarterly', 'legal_and_compliance/09_CERTIN_REPORTING_PROCEDURE.md', now);
      insDoc.run('doc_audit', 'RIDS-SEC-012', 'Security Audit Baseline & Findings', 'Security Engineering', 'Quarterly', 'legal_and_compliance/12_SECURITY_AUDIT_REPORT_TEMPLATE_AND_FINDINGS.md', now);
      insDoc.run('doc_legal', 'RIDS-LEG-013', 'Legal Compliance Review Report', 'Legal & Regulatory Affairs', 'Per State Launch', 'legal_and_compliance/13_LEGAL_COMPLIANCE_REPORT.md', now);
    }

    const findCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM security_audit_findings').get() as { cnt: number }
    ).cnt;
    if (findCount === 0) {
      const insFind = this.db.prepare(`
        INSERT INTO security_audit_findings
          (id, severity, component, observation, remediation, owner, deadline, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insFind.run('VULN-001', 'CRITICAL', 'rids_backend runtime npm', 'npm audit --omit=dev flagged mongoose, mongodb, @nestjs/mongoose (3 Critical)', 'Upgrade Mongoose/MongoDB driver packages to patched releases & re-run tests', 'Backend Lead', 'Before Production', 'OPEN', now);
      insFind.run('VULN-002', 'HIGH', 'rids_backend Express layer', 'npm audit --omit=dev flagged @nestjs/platform-express, body-parser, multer (3 High)', 'Upgrade Express/Multer packages & verify multipart/JSON limits', 'Backend Lead', 'Before Production', 'OPEN', now);
      insFind.run('VULN-003', 'HIGH', 'rids_admin runtime npm', 'npm audit --omit=dev flagged postcss (1 High, 1 Moderate)', 'Upgrade Next.js / postcss toolchain & re-verify build', 'Frontend Lead', 'Before Production', 'OPEN', now);
      insFind.run('VULN-004', 'HIGH', 'MongoDB Cluster 1 (zv74rry)', 'Connection from 223.238.131.103 rejected by Atlas IP Access List', 'Configure PrivateLink / strict egress IP allowlist before prod cutover', 'Infra Lead', 'Before Production', 'OPEN', now);
      insFind.run('VULN-005', 'HIGH', 'External Independent VAPT', 'CERT-In empanelled independent pentest not yet executed', 'Execute authorized VAPT across APKs, APIs, DBs & archive retest report', 'CISO', 'Before Production', 'PENDING', now);
    }

    const evCount = (
      this.db.prepare('SELECT COUNT(*) as cnt FROM compliance_evidence_register').get() as { cnt: number }
    ).cnt;
    if (evCount === 0) {
      const insEv = this.db.prepare(`
        INSERT INTO compliance_evidence_register
          (id, requirement, legal_reference, technical_implementation, test_evidence, responsible_person, implementation_date, review_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insEv.run('EV-01', 'Independent Privacy Notice & Free Consent Withdrawal', 'DPDP Act Sec 5 & 6', 'GET /privacy/notice + 1-tap consent switches in Customer & Captain /privacy screens', 'test/india-compliance.spec.ts (PASS)', 'DPO Designate', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
      insEv.run('EV-02', 'Data Principal Access, Correction, Erasure & Grievance', 'DPDP Act Sec 11-13', 'Customer/Captain DPDP Rights UI + Admin PII anonymization keeping tax holds', 'test/india-compliance.spec.ts (PASS)', 'Privacy Engineering Lead', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
      insEv.run('EV-03', 'Children Verifiable Parental Consent & Zero Tracking', 'DPDP Act Sec 9', 'POST /privacy/customer/age-check rejecting unverified <18 & disabling promos', 'test/india-compliance.spec.ts (PASS)', 'DPO & Legal Counsel', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
      insEv.run('EV-04', 'KMS Field Encryption, Dual-DB Separation & Redis Lua Limits', 'DPDP Rules Rule 6', 'KmsEnvelopeService AES-256-GCM + rids_user_db/rids_security_db + Lua rate limiters', 'test/user-platform.spec.ts & security-hardening.spec.ts (PASS)', 'CISO / Security Lead', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
      insEv.run('EV-05', '6h CERT-In Reporting, 72h DPB Workflow & 7 Breach Drills', 'CERT-In 2022 & DPDP Rules', 'Breach tracker + automated 7-scenario breach & credential revocation test suite', 'test/breach-simulation.spec.ts (PASS)', 'SOC / CERT-In PoC', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
      insEv.run('EV-06', 'Automated Data Retention Sweep Respecting Statutory Holds', 'DPDP Sec 8(7) & Tax/CERT-In', 'IndiaComplianceService.runRetentionSweep() + retention_job_runs audit log', 'test/breach-simulation.spec.ts (PASS)', 'Data Governance Lead', '2026-12-21', 'TESTED_LEGAL_REVIEW_PENDING');
    }
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }

  private migrateColumns(): void {
    this.ensureColumn('drivers', 'email', 'TEXT');
    this.ensureColumn('drivers', 'address', 'TEXT');
    this.ensureColumn('drivers', 'dob', 'TEXT');
    this.ensureColumn('drivers', 'working_city', "TEXT DEFAULT 'Bengaluru'");
    this.ensureColumn('drivers', 'service_categories', 'TEXT');
    this.ensureColumn('drivers', 'verification_status', "TEXT NOT NULL DEFAULT 'PENDING'");
    this.ensureColumn('drivers', 'verification_notes', 'TEXT');
    this.ensureColumn('drivers', 'completed_rides_count', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('drivers', 'language', "TEXT NOT NULL DEFAULT 'en'");
    this.ensureColumn('drivers', 'fcm_token', 'TEXT');
    this.ensureColumn('drivers', 'is_profile_complete', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('drivers', 'accuracy_meters', 'REAL');
    this.ensureColumn('drivers', 'speed_mps', 'REAL');
    this.ensureColumn('drivers', 'location_recorded_at', 'TEXT');
    this.ensureColumn('trips', 'assignment_type', "TEXT NOT NULL DEFAULT 'MANUAL'");
    this.ensureColumn('users', 'account_status', "TEXT NOT NULL DEFAULT 'ACTIVE'");
    this.ensureColumn('users', 'suspension_reason', 'TEXT');
    this.ensureColumn('support_tickets', 'priority', "TEXT NOT NULL DEFAULT 'MEDIUM'");
    this.ensureColumn('support_tickets', 'assigned_agent', 'TEXT');
    this.ensureColumn('support_tickets', 'resolution_notes', 'TEXT');
    this.ensureColumn('sos_alerts', 'assigned_officer', 'TEXT');
    this.ensureColumn('sos_alerts', 'resolution_notes', 'TEXT');
    this.ensureColumn('coupons', 'city', 'TEXT');
    this.ensureColumn('data_breach_incidents', 'cert_in_reportable', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumn('data_breach_incidents', 'dpdp_reportable', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumn('data_breach_incidents', 'workflow_step', "TEXT NOT NULL DEFAULT '1_DETECTED'");
    this.ensureColumn('data_breach_incidents', 'scenario_type', 'TEXT');
    this.ensureColumn('data_breach_incidents', 'final_report_summary', 'TEXT');
  }

  private seedSubscriptionPlans(): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM subscription_plans')
      .get() as { cnt: number };
    if (countRow.cnt > 0) return;

    const insert = this.db.prepare(`
      INSERT INTO subscription_plans (code, name, description, price_inr, duration_days, platform_fee_percent, features_json, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);

    insert.run(
      'FREE',
      'Free Plan',
      'Zero upfront cost. Pay standard 15% platform fee per completed ride.',
      0,
      30,
      15,
      JSON.stringify([
        '₹0 upfront subscription',
        'Standard 15% platform commission',
        'All Bike, Auto & Cab ride requests',
      ]),
    );
    insert.run(
      'DAILY_PRO',
      'Daily Pro',
      'Unlimited zero-commission RIDS rides for 24 hours.',
      19,
      1,
      0,
      JSON.stringify([
        '₹19/day pass',
        '0% RIDS platform commission',
        'Priority dispatch & Smart Auto-Accept',
      ]),
    );
    insert.run(
      'MONTHLY_PRO',
      'Monthly Pro',
      'Best value for full-time Captains: 0% platform commission for 30 days.',
      570,
      30,
      0,
      JSON.stringify([
        '₹570 for 30 days (₹19/day)',
        '0% RIDS platform commission',
        'Priority dispatch & instant payout support',
      ]),
    );
  }

  private seedOffers(): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM coupons')
      .get() as { cnt: number };
    if (countRow.cnt > 0) {
      return;
    }

    const insert = this.db.prepare(`
      INSERT INTO coupons (code, title, description, discount_type, discount_value, max_discount, min_booking_amount, vehicle_categories, expires_at, active, max_uses_per_user)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const futureDate = new Date(
      Date.now() + 365 * 24 * 60 * 60 * 1000,
    ).toISOString();

    insert.run(
      'RIDS50',
      '50% Off First Ride',
      'Get 50% off up to ₹75 on your RIDS ride',
      'PERCENTAGE',
      50,
      75,
      60,
      null,
      futureDate,
      1,
      2,
    );
    insert.run(
      'AUTO25',
      'Flat ₹25 Off on Auto',
      'Save ₹25 on Auto-rickshaw rides above ₹80',
      'FLAT',
      25,
      25,
      80,
      JSON.stringify(['AUTO']),
      futureDate,
      1,
      5,
    );
    insert.run(
      'CAB100',
      '₹100 Off Luxury Cabs',
      'Flat ₹100 off on Sedan & SUV bookings above ₹350',
      'FLAT',
      100,
      100,
      350,
      JSON.stringify(['SEDAN', 'SUV']),
      futureDate,
      1,
      3,
    );
    insert.run(
      'BIKE15',
      '₹15 Off Bike Express',
      'Quick commute discount on Bike rides above ₹40',
      'FLAT',
      15,
      15,
      40,
      JSON.stringify(['BIKE']),
      futureDate,
      1,
      10,
    );
  }

  private seedAdminData(): void {
    const now = new Date().toISOString();

    const adminCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM admins')
      .get() as { cnt: number };
    if (adminCount.cnt === 0) {
      const email =
        process.env.ADMIN_BOOTSTRAP_EMAIL ?? 'superadmin@rids.in';
      const rawPassword =
        process.env.ADMIN_BOOTSTRAP_PASSWORD ?? 'RidsAdmin@2026!';
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = crypto.scryptSync(rawPassword, salt, 64).toString('hex');
      const passwordHash = `${salt}:${derived}`;

      this.db
        .prepare(
          `INSERT INTO admins (
            id, email, password_hash, full_name, role, permissions_json,
            assigned_city, mfa_enabled, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'SUPER_ADMIN', ?, NULL, 0, 1, ?, ?)`,
        )
        .run(
          'adm-super-001',
          email.toLowerCase(),
          passwordHash,
          'RIDS Chief Administrator',
          JSON.stringify(['*']),
          now,
          now,
        );
    }

    const fareCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM fare_configs')
      .get() as { cnt: number };
    if (fareCount.cnt === 0) {
      const insertFare = this.db.prepare(`
        INSERT INTO fare_configs (
          id, city, vehicle_category, base_fare, per_km, per_min, min_fare,
          waiting_fee, cancellation_fee, night_charge_percent, peak_multiplier,
          tax_percent, customer_discount_percent, platform_fee_percent, version, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 2, 25, 20, 1.0, 5, 0, 15, 1, 1, ?)
      `);
      const defaults: Array<[string, number, number, number, number]> = [
        ['BIKE', 20, 7.5, 1.0, 30],
        ['AUTO', 30, 12, 1.5, 45],
        ['MINI_CAB', 50, 15, 2.0, 85],
        ['SEDAN', 70, 18, 2.5, 120],
        ['SUV', 100, 24, 3.0, 180],
      ];
      for (const [cat, base, km, min, minFare] of defaults) {
        insertFare.run(
          `fare-blr-${cat.toLowerCase()}`,
          'Bengaluru',
          cat,
          base,
          km,
          min,
          minFare,
          now,
        );
      }
    }

    const cityCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM cities')
      .get() as { cnt: number };
    if (cityCount.cnt === 0) {
      this.db
        .prepare(
          `INSERT INTO cities (
            id, state, city, service_zones_json, pin_codes, available_categories_json,
            operating_status, regulatory_verified, licence_number, support_phone, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          'city-blr',
          'Karnataka',
          'Bengaluru',
          JSON.stringify(['Indiranagar', 'Koramangala', 'MG Road', 'Whitefield']),
          '560001,560034,560038,560066',
          JSON.stringify(['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV']),
          'ACTIVE',
          1,
          'KA-AGG-2026-001',
          '+918040000743',
          now,
          now,
        );
    }

    const settingsCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM system_settings')
      .get() as { cnt: number };
    if (settingsCount.cnt === 0) {
      this.db
        .prepare(
          `INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
        )
        .run(
          'platform',
          JSON.stringify({
            companyName: 'RIDS Mobility India Pvt. Ltd.',
            brandTagline: 'CONTROL YOUR RIDES. GROW YOUR BUSINESS.',
            currency: 'INR',
            supportEmail: 'support@rids.in',
            supportPhone: '+911800000743',
            languages: ['en', 'hi'],
            paymentProvider: 'razorpay_sandbox',
            notificationProvider: 'fcm',
            dualApprovalThresholdInr: 10000,
            gstPercent: 5,
          }),
          now,
        );
    }
  }
}
