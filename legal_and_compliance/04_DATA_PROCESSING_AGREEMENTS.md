# RIDS INDIA — MASTER DATA PROCESSING AGREEMENT (DPA) & VENDOR SCHEDULES

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-LEG-004 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Counsel & Vendor Execution]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Privacy & Vendor Governance |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act, 2023 Sec 8(2); DPDP Rules, 2025; CERT-In Directions, 2022) |
| **Review Schedule** | Annual & on vendor onboarding/renewal |

---

## 1. Legal Role Classification (Not Every Partner Is Automatically a Processor)
Under the DPDP Act, 2023, RIDS evaluates each vendor's actual degree of control over purpose and means before contracting:

| Vendor Category | Example Partners | Legal Role Determination |
|---|---|---|
| **Cloud Infrastructure & Database** | MongoDB Atlas (`ap-south-1`), Cloud KMS, Redis Hosting | **Data Processor** (processes encrypted/structured data strictly on RIDS instructions) |
| **SMS / WhatsApp OTP Dispatch** | Fast2SMS, MSG91 | **Data Processor** (transmits OTP messages strictly on RIDS API instructions; telecom routing laws apply separately) |
| **Customer Support & Ticketing** | Support Desk / CRM Tools | **Data Processor** (processes ticket data on RIDS instructions) |
| **Document / KYC Verification** | Authorized KYC / Vahan / Sarathi API Providers | **Data Processor** (or Statutory Gateway acting under specific verification instruction; no retention beyond audit ref) |
| **Payment Gateways** | Razorpay, Cashfree | **Independent Data Fiduciary / Regulated Payment Aggregator** under RBI PA/PG & PMLA rules (alongside Processor obligations for merchant checkout) |
| **Maps & Navigation APIs** | Google Maps Platform | **Independent Controller / Data Fiduciary** for core map telemetry & **Data Processor** where enterprise DPA terms apply |

---

## 2. Standard Mandatory Clauses (All Data Processors)
1. **Processing Strictly on Instructions:** Processor shall process Personal Data solely for the documented scope, duration, and purposes in Schedule A.
2. **Confidentiality & Personnel Vetting:** Bound personnel with role-based least-privilege access.
3. **Reasonable Security Safeguards (DPDP Rules 2025):** Encryption in transit (TLS 1.2+/1.3) and at rest (AES-256), MFA for admin access, vulnerability patching, and log retention supporting CERT-In 180-day & DPDP 365-day mandates.
4. **Subprocessors:** Prior written notification/approval; flow-down obligations equivalent to this DPA.
5. **Data Breach Assistance:** Notify RIDS immediately (target **within 2 hours** of detection) to enable RIDS to meet 6-hour CERT-In and 72-hour DPDP reporting timelines.
6. **Data Principal Rights Assistance:** Assist RIDS within 48 hours for access, correction, and erasure requests.
7. **Retention, Return & Secure Deletion:** Delete or return all personal data within 30 days after contract end unless Indian law mandates retention.
8. **Cross-Border Transfers & Government Requests:** Comply with GoI DPDP Section 16 restrictions; notify RIDS of lawful government requests unless legally prohibited.
9. **Audit Rights & Indemnity:** Annual SOC2/ISO27001/CERT-In audit reports + reasonable inspection rights and breach indemnity.

---

## 3. Separate Provider Templates (Schedules)
- **Template 3A — Cloud Hosting & Database (MongoDB Atlas / Cloud KMS):** Data region locked to India (`ap-south-1`), Atlas encrypted backups + PITR, restricted VPC peering/IP allowlist, KMS key separation.
- **Template 3B — SMS / WhatsApp OTP (Fast2SMS / DLT):** Scope limited to `+91` mobile & transient OTP text; zero secondary marketing use; DLT-compliant sender ID upon production.
- **Template 3C — Payment Gateways (Razorpay / Cashfree):** Dual RBI/NPCI regulatory compliance clause; PCI-DSS attestation; signed HMAC webhooks; zero raw CVV/UPI PIN storage.
- **Template 3D — Maps & Location (Google Maps):** Coordinates/addresses only (no passenger names or phone numbers sent in map API payloads); key IP/package restriction enforced.
- **Template 3E — Customer Support Providers:** Ticket-scoped PII masking; RBAC enforcement; automatic PII redaction after retention expiry.
- **Template 3F — Document / KYC Verification:** Short-lived verification tokens; return status + masked verification reference only; forbid secondary commercial retention of DL/RC/PAN scans.
