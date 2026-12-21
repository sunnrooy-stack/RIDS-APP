# RIDS INDIA — CERT-IN CYBER INCIDENT REPORTING PROCEDURE (6-HOUR SLA)

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-SOP-009 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending CERT-In PoC Registration]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Security Operations & Incident Response |
| **Approval Status** | `DRAFT — OPERATIONAL & LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (CERT-In Directions No. 20(3)/2022-CERT-In dated 28 April 2022) |
| **Review Schedule** | Quarterly |

---

## 1. Designated Point of Contact (PoC)
- **Primary PoC:** `[Name Pending Appointment]` — `certin-poc@rids.in` (`+91 1800-000-743`)
- **Reporting Channels:** Official CERT-In portal / `incident@cert-in.org.in` / prescribed fax/email per current CERT-In instructions.

## 2. Covered Incidents (Annexure I)
Targeted scanning/probing of critical systems, compromise of critical infrastructure, unauthorized access to IT systems/data, defacement/intrusion, malicious code/ransomware, DDoS impacting availability, identity theft/spoofing/phishing, and cloud/API/mobile app security breaches.

## 3. Six-Hour Mandatory Execution Procedure
- **T+0 min:** Incident logged via `POST /api/v1/admin/india-compliance/breaches` (system auto-stamps `cert_in_deadline_at = detectedAt + 6h`, computes SHA-256 `evidence_hash`, and runs `ntp-verify`).
- **T+15 min:** PoC assesses whether incident falls under Annexure I independently of DPDP personal data breach triage.
- **T+30 min:** Containment & credential revocation (`logout-all`, KEK rotation, IP block) executed without altering preserved forensic logs (180-day rolling ICT logs synchronized via NIC/NPL NTP).
- **T+4h (Target Submission <= 6h):** Submit CERT-In incident report (Incident Type, Detection Timestamp UTC/IST synchronized, Affected Systems, Attack Vector, Containment Steps, PoC Details) and record `cert_in_ref` via `PATCH /api/v1/admin/india-compliance/breaches/:id`.
