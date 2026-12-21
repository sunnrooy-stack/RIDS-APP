# RIDS INDIA — USER DATA REQUEST & GRIEVANCE PROCEDURE (DPDP SEC 11–13)

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-SOP-010 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending DPO Approval]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Privacy Operations & Grievance Redressal |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act, 2023 Sections 11–13; DPDP Rules, 2025) |
| **Review Schedule** | Semi-annual |

---

## Standard Operating Steps
1. **Authentication & Verification:** Requests submitted via authenticated `/privacy` screens in RIDS Customer or Captain apps (`JwtAuthGuard` / `DriverJwtAuthGuard`), or verified offline via `privacy@rids.in`.
2. **Access & Portability:** Instant summary via `GET /api/v1/privacy/customer/summary` or `/driver/summary` and structured export via `/export`.
3. **Correction:** Profile correction submitted via `PATCH /api/v1/customer/profile` or `CORRECTION` request queued in Admin Privacy Center.
4. **Consent Withdrawal:** Instant 1-tap toggle via `POST /api/v1/privacy/*/consents`; immediately stops optional marketing or Captain dispatch GPS tracking.
5. **Grievance Redressal:** Tracked in `dpdp_rights_requests` with a 7-day internal resolution SLA (within statutory grievance timelines) before escalation to the Data Protection Board of India.
