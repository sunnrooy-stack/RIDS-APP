# RIDS INDIA — ACCOUNT DELETION & VERIFIED ERASURE POLICY

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-POL-011 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Legal Approval]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Privacy Engineering & Compliance |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act, 2023 Section 12(3) & Tax/Security Laws) |
| **Review Schedule** | Annual |

---

## Verified Erasure Workflow
When an `ERASURE` request is submitted (`POST /api/v1/privacy/*/requests` or `POST /api/v1/users/account-deletion`) and fulfilled (`PATCH /api/v1/admin/india-compliance/requests/:id` with `status: FULFILLED`):
1. **Session & Device Revocation:** All active JWT/refresh sessions and push tokens are immediately revoked (`401 Unauthorized` enforced).
2. **PII Anonymization:** Name (`Deleted User` / `Deleted Captain`), email, profile photo, saved addresses, emergency contacts, and GPS sharing flags are erased/anonymized; KMS field encryption keys for deleted records are invalidated in MongoDB workflows.
3. **Statutory Legal Holds Preserved:** Immutable tax invoices, Razorpay/Cashfree payment ledgers, Captain payout settlements (Income Tax/GST 8-year hold), CERT-In 180-day ICT logs, and DPDP Rule 6 1-year security logs are retained exclusively in restricted immutable stores and **never** deleted early.
