# RIDS INDIA — COMPLIANCE & SECURITY REMEDIATION PLAN

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-REM-015 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `2026-12-21` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Engineering, CISO & Legal |
| **Approval Status** | `ACTIVE PLAN — TRACKED IN ADMIN COMPLIANCE` |
| **Applicable Jurisdiction** | Republic of India |
| **Review Schedule** | Weekly launch-readiness review |

---

## Sequenced Remediation Roadmap (Pre-Production Gate)

| Priority | Action Item | Gap / Finding Ref | Owner | Verification Gate |
|---|---|---|---|---|
| **P0** | Upgrade `mongoose`, `mongodb`, `@nestjs/mongoose`, `@nestjs/platform-express`, `multer`, `body-parser`, `postcss` to patched versions | `VULN-001..003`, `GAP-01` | Platform Lead | `npm audit --omit=dev` shows 0 Critical/High + full Jest & Next build pass |
| **P0** | Whitelist/PrivateLink Cluster 1 (`zv74rry`), bind Cloud KMS KEKs, enable Atlas PITR encrypted backups & test restore drill | `VULN-004`, `GAP-03` | Infra & Sec Lead | Both `rids_user_db`/`rids_captain_db` & `rids_security_db` pass live health & restore test |
| **P0** | Obtain State Motor Vehicle Aggregator Licences per launch city before toggling `regulatory_verified = 1` | `GAP-05` | Operations & Legal | Uploaded licence refs verified in `/compliance` |
| **P1** | Engage qualified Indian legal counsel to review & approve Docs `01`–`11` and appoint named DPO + CERT-In PoC | `GAP-06` | Legal Counsel | Approval status updated from `LEGAL_REVIEW_PENDING` to `APPROVED` |
| **P1** | Execute DPAs / verified PA-PG agreements with MongoDB Atlas, Fast2SMS, Razorpay/Cashfree, Google Maps, FCM, KYC vendor | `GAP-04` | Legal & Procurement | Processor inventory updated with executed DPA dates |
| **P1** | Conduct authorized independent VAPT (including mobile APKs, APIs, DBs, cloud) via CERT-In empanelled auditor | `VULN-005`, `GAP-02` | CISO | Clean retest report archived in `12_SECURITY_AUDIT_REPORT` |
| **P2** | Execute k6 load test (`k6/user-platform-load.js`) on staged K8s cluster & verify `chrony` NIC/NPL NTP peering | `VULN-006`, `GAP-07` | SRE Lead | Documented P95/P99 latency + NTP offset <= 50 ms |
