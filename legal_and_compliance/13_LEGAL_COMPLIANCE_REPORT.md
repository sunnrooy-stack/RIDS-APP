# RIDS INDIA — LEGAL COMPLIANCE REVIEW REPORT

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-LEG-013 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Counsel Verification]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Legal & Regulatory Affairs |
| **Approval Status** | `DRAFT — QUALIFIED INDIAN COUNSEL REVIEW REQUIRED` |
| **Applicable Jurisdiction** | Republic of India |
| **Review Schedule** | Prior to each state launch & upon statutory notification |

---

## 1. Statutory & Regulatory Assessment Summary

| Statute / Guideline | Key Obligations Reviewed | Technical Readiness | Legal / Operational Dependencies |
|---|---|---|---|
| **DPDP Act, 2023** | Notice (Sec 5), Consent & Withdrawal (Sec 6), Children under 18 Parental Consent (Sec 9), Access/Correction/Erasure/Grievance (Sec 11–13), Safeguards & Retention (Sec 8) | Privacy dashboards, 1-tap consent withdrawal, age-gate & PII anonymization built and tested | Verify exact GoI phased commencement dates, appoint DPO, validate verifiable parental consent mechanism (e.g. DigiLocker) |
| **DPDP Rules, 2025** | Reasonable Security Safeguards, 1-year security log retention (Rule 6), Data Breach initial notice + 72h detailed filing | KMS AES-256-GCM, 365-day log schedule, breach tracker with 72h countdown built | Counsel confirmation on notified effective dates and DPB reporting portal formats |
| **IT Act, 2000 & IT Rules** | Sec 43A reasonable security practices, Sec 72A privacy protection, Grievance Officer disclosure | RBAC, encryption, access logging, grievance SLA queue | Publish final approved Policy & Grievance Officer name |
| **CERT-In Directions (28-Apr-2022)** | 6h cyber incident reporting, PoC registration, 180-day ICT logs in India, NIC/NPL NTP sync | 6h breach timer, 180d retention table, live UDP NTP check | Register official PoC & verify host `chrony` NTP peering in India region |
| **Consumer Protection Act, 2019** | Fair fare transparency, cancellation/refund clarity, no unfair liability exclusions | Pre-booking fare breakdown & server-verified Razorpay/UPI refunds | Legal vetting of Customer Terms fairness & E-Commerce Rules applicability |
| **Motor Vehicles Act, 1988 & MV Aggregator Guidelines** | Driver DL, commercial badge, insurance, fitness, safety training, 24x7 control room, state aggregator licence | Document expiry gating, SOS center, city regulatory approval flag (`regulatory_verified`) | **CRITICAL:** Central guidelines do **not** automatically permit launch in every state; obtain state transport aggregator licence per launch state (Karnataka, Maharashtra, Delhi, etc.) |
| **Payment & RBI PA-PG / NPCI Rules** | Server-side transaction verification, zero CVV/UPI PIN storage, GST & payout separation | Razorpay/Cashfree adapter with HMAC verification, prohibited field blocker | Switch from sandbox to KYC-approved production merchant accounts & audited tax invoicing |
