# RIDS INDIA — THIRD-PARTY VENDOR & PROCESSOR SECURITY POLICY

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-POL-008 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Procurement & CISO Sign-Off]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Information Security & Procurement |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act Sec 8(2), RBI Guidelines, CERT-In 2022) |
| **Review Schedule** | Annual |

---

## Controls Required Before Production Onboarding
1. **Legal Role Classification:** Determine Data Processor vs Independent Fiduciary capacity before signing (`04_DATA_PROCESSING_AGREEMENTS.md`).
2. **DPA Execution:** Executed DPA / compliant RBI PA-PG terms prior to live PII transmission.
3. **Security Attestation:** Current ISO/IEC 27001, SOC 2 Type II, PCI-DSS (payments), or CERT-In audit verification.
4. **Least-Privilege Integration:** Server-side API keys only (`FAST2SMS_API_KEY`, `RAZORPAY_KEY_SECRET`), HTTP key restriction on `GOOGLE_MAPS_API_KEY`, webhook HMAC verification, and SSRF outbound HTTPS guards (`assertSafeOutboundUrl`).
5. **Offboarding & Revocation:** Immediate API key revocation and written data deletion certification within 30 days of termination.
