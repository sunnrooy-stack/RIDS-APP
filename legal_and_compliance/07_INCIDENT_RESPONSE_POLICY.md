# RIDS INDIA — INCIDENT RESPONSE POLICY (15-STEP WORKFLOW)

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-POL-007 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending CISO & Legal Sign-Off]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Security Operations Center (SOC) & Privacy Office |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (CERT-In Directions 28-Apr-2022 & DPDP Act/Rules) |
| **Review Schedule** | Quarterly & post-incident |

---

## 1. Severity Levels
- **CRITICAL:** Active personal data exfiltration, DB/KMS compromise, ransomware, or stolen Super Admin credentials (`< 15 min` response).
- **HIGH:** Unauthorized account takeover pattern, payment anomaly, or GPS leakage (`< 30 min` response).
- **MEDIUM:** Repeated brute-force/scraping blocked by WAF/rate-limiter (`< 4h` review).
- **LOW:** Single suspicious login or policy violation attempt (`< 24h` review).

## 2. Mandatory 15-Step Workflow (Enforced in Backend & Admin UI)
1. **Incident Detection** (automated alerts in `user_security_events` / `suspicious_user_activity`)
2. **Incident Classification** (`CRITICAL | HIGH | MEDIUM | LOW` + independent `certInReportable` vs `dpdpBreachReportable` triage)
3. **Incident Recording** (`data_breach_incidents` with auto-calculated 6h CERT-In & 72h DPB deadlines)
4. **Immediate Containment** (isolate compromised nodes/buckets/endpoints)
5. **Credential Revocation** (`logout-all`, admin session revocation, API key & KMS KEK rotation)
6. **Access Restriction** (`user_block_records` IP/Device/User blocks)
7. **Evidence Preservation** (SHA-256 `evidence_hash`, append-only 180d/365d ICT/security logs)
8. **Forensic Investigation** (timeline, root cause, entry vector)
9. **Affected-Person Identification** (exact Customer/Captain IDs & data categories)
10. **Legal Reporting Assessment** (separate assessment for CERT-In vs DPDP Board)
11. **Regulatory Notification** (CERT-In within 6 hours; DPB initial without delay + detailed within 72 hours)
12. **Affected-User Notification** (clear plain-language notice + protective steps)
13. **Service Recovery** (clean restore from verified encrypted backups)
14. **Corrective Security Measures** (patches, rule updates, re-testing)
15. **Final Incident Report** (post-mortem, board sign-off, closure)
