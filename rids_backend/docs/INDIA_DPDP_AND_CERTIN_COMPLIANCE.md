# RIDS India — Government Data Protection & Legal Compliance Framework

> **Regulatory Accuracy Disclaimer**: Technical safeguards and automated test evidence do not constitute government certification or formal legal approval. Final production launch requires verification of current GoI notifications, DPDP Rules 2025 staged commencement dates, CERT-In PoC registration, and state Motor Vehicle / Aggregator licences by qualified Indian legal counsel.

## 1. Covered Indian Statutes & Directions
1. **Digital Personal Data Protection Act, 2023 (DPDP Act)** — Notice (Sec 5), Purpose & Free Consent Withdrawal (Sec 6), Children's Verifiable Parental Consent & Zero Behavioral Tracking (Sec 9), Access/Correction/Erasure/Grievance Rights (Sec 11–13), Security Safeguards & Retention (Sec 8).
2. **Digital Personal Data Protection Rules, 2025** — Reasonable Security Safeguards, 1-year security-log retention (Rule 6 upon commencement), and personal data breach reporting (initial without delay + detailed within 72 hours, subject to applicable notified Rules).
3. **Information Technology Act, 2000 & CERT-In Directions (28 April 2022)** — Designated CERT-In Point of Contact, 6-hour incident reporting capability, rolling 180-day ICT log retention in Indian jurisdiction, NTP synchronization (`time.nplindia.org` / NIC), and append-only evidence preservation.
4. **Motor Vehicles Act & Aggregator Guidelines** — Driver DL, RC, Insurance, Fitness validation and per-city regulatory gating.

## 2. Implemented Technical Controls Across RIDS Stack
- **Backend (`src/modules/compliance/`)**: Independent Privacy Notice, 1-tap Consent Grant/Withdrawal (`dpdp_consents`, stopping Captain GPS sharing on withdrawal), Age/Guardian Verification (`dpdp_child_guardian_consents`), DPDP Rights SLA & verified PII Anonymization preserving statutory tax/audit ledgers, Breach Incident Manager (`cert_in_deadline_at` +6h & `dpb_72h_deadline_at` +72h), 8-domain Retention Schedule (`ict_retention_schedule`), Third-Party Processor Inventory (`data_processors_inventory`), NIC/NPL NTP verification (`ntp_sync_checks`), and Live Legal Register (`legal_compliance_register`).
- **Databases**: Separate SQLite/MongoDB Atlas (`ap-south-1` India) isolation (`rids_captain_db`, `rids_user_db`, `rids_security_db`) with KMS AES-256-GCM field encryption and HMAC-SHA256 blind indexes; mobile apps never connect directly to any database.
- **RIDS Admin Panel (`/compliance`)**: Real-time monitoring of privacy requests, consent withdrawals, pending erasures, breach 6h/72h countdowns, NTP checks, vendor DPAs, minor consent checks, and legal register.
- **RIDS Customer & Captain Apps (`/privacy`)**: Self-service Privacy Notice, Personal Data Summary, 1-tap Consent Switches, Data Export JSON, Correction, Grievance, Erasure Request, DPO Contact, and Customer Age/Parental Consent workflow.

## 3. Compliance Status Summary
- **TESTED**: Customer/Captain Privacy Summary & Export, 1-tap Consent Withdrawal, Age/Parental Consent Check, Erasure Anonymization preserving statutory ledgers, Breach 6h CERT-In & 72h DPB timelines, Legal Register & Admin Overview APIs (`test/india-compliance.spec.ts`).
- **IMPLEMENTED**: Live UDP NTP check endpoint (`POST /api/v1/admin/india-compliance/ntp-verify`), Processor Inventory tracking.
- **LEGAL_REVIEW_PENDING**: Final GoI commencement verification, signed third-party DPAs, production CERT-In PoC filing, and DigiLocker/parental age-verification provider integration.
