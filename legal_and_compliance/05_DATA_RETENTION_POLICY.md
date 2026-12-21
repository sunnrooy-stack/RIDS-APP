# RIDS INDIA — DATA RETENTION POLICY & SCHEDULE

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-POL-005 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Counsel Sign-Off]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Data Governance & Engineering |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act Sec 8(7), DPDP Rules Rule 6, CERT-In 2022, Tax/MV Laws) |
| **Review Schedule** | Annual |

---

## 1. Retention Schedule Matrix (Implemented in `ict_retention_schedule`)

| Category | Domain | Active Retention | Statutory / Legal Basis | Disposal / Anonymization Rule |
|---|---|---|---|---|
| `ACCOUNT_INFO` | Customer & Captain Profiles | Account life + **1,095 days** (3 yrs) inactivity | DPDP Act Sec 8(7) purpose limitation | KMS DEK destruction + PII anonymization |
| `GPS_HISTORY` | Trip & Driver GPS History | **90 days** (`GPS_HISTORY_RETENTION_DAYS`) | DPDP Data Minimization | Automated TTL purge / anonymization |
| `RIDE_RECORDS` | Bookings & Invoices | **1,095 days** (3 yrs) | MV Aggregator Guidelines & Consumer Act | Pseudonymize personal identifiers post-3y |
| `FINANCIAL_INFO` | Payments, GST & Payouts | **2,920 days** (8 yrs) | Income Tax Act & GST Rules | **Legal Hold:** Preserved in immutable ledger even after account deletion |
| `IDENTITY_DOCS` | Driver DL, RC, Insurance | Offboarding + **1,095 days** | Motor Vehicles Act, 1988 | Signed URL revoke + secure object erase |
| `AUTH_SESSIONS` | JWT Refresh & OTP Challenges | **30 days** (OTP **5 min**) | Security hygiene | Redis TTL & automated SQL/Mongo sweep |
| `SECURITY_LOGS` | Security & Access Logs | **365 days** | DPDP Rules 2025 (Rule 6 upon commencement) | Append-only WORM/encrypted archive |
| `AUDIT_TRAILS` | ICT & Admin Audit Trails | **180 days minimum** in India | CERT-In Directions 28-Apr-2022 | Append-only hash-verified log store |

## 2. Automated Enforcement
Executed via `IndiaComplianceService.runRetentionSweep()` (and `POST /api/v1/admin/india-compliance/retention/run`), purging expired auth challenges/sessions while respecting `legal_hold_prevents_early_erasure = 1`.
