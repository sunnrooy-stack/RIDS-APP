# RIDS INDIA — SECURITY AUDIT REPORT & OBSERVED VULNERABILITY FINDINGS

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-SEC-012 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `2026-12-21 (Internal Pre-Audit Baseline)` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Security Engineering & External Audit Liaison |
| **Approval Status** | `INTERNAL BASELINE — INDEPENDENT CERT-IN EMPANELLED VAPT PENDING` |
| **Applicable Jurisdiction** | Republic of India (CERT-In / DPDP Rules 2025) |
| **Review Schedule** | Quarterly & pre-production release |

---

## 1. Executive Summary & Honesty Statement
This baseline captures automated static/dynamic tests and dependency vulnerability scans actually executed on `rids_backend` and `rids_admin` on `2026-12-21`. **Independent third-party VAPT by a qualified (and where applicable, CERT-In empanelled) auditor has NOT yet been executed.** No Critical or High findings may remain open before production launch unless an explicitly approved exception exists.

## 2. Audit Scope
RIDS Customer App (Flutter), RIDS Captain App (Flutter), RIDS Admin Panel (Next.js), RIDS Backend (NestJS), MongoDB (`rids_captain_db`, `rids_user_db`, `rids_security_db`), Redis Cluster, Kafka, Kong/Nginx Gateway configs, CI/CD & dependencies.

## 3. Observed Automated Scan Results (2026-12-21)
- **Automated Security & Integration Tests:** `9/9` Jest suites (`37/37` tests) passed covering NoSQL injection blocking, OTP anti-SMS-bombing, constant-time API key verification, JWT/refresh rotation theft revocation, user-level Redis Lua rate limiting, cross-DB isolation, and DPDP/CERT-In workflows.
- **Secret Scan:** No hardcoded MongoDB credentials or Fast2SMS API keys in `src/` TypeScript files (keys stored in `.env` server-side only).
- **Dependency Scan (`npm audit --omit=dev`) — REAL OPEN FINDINGS:**
  - `rids_backend` runtime (`--omit=dev`): **12 advisories** (`3 Critical`, `3 High`, `6 Moderate`) involving `@nestjs/mongoose`, `mongoose`, `mongodb`, `@nestjs/platform-express`, `body-parser`, `multer`. Full tree including devDependencies: `34` advisories (`5 Critical`, `3 High`, `26 Moderate`).
  - `rids_admin` runtime (`--omit=dev`): **2 advisories** (`1 High`, `1 Moderate`) involving `postcss`. Full tree including devDependencies: `13` advisories (`3 Critical`, `1 High`, `9 Moderate`).

## 4. Prioritized Findings Register

| Finding ID | Severity | Component | Observation & Impact | Recommended Fix | Owner | Target Deadline | Status |
|---|---|---|---|---|---|---|---|
| `VULN-001` | **CRITICAL** | `rids_backend` dependencies | `mongoose`/`mongodb`/`@nestjs/mongoose` advisories reported by `npm audit --omit=dev` | Upgrade `mongoose`, `mongodb`, `@nestjs/mongoose` to patched major/minor releases & regression test | Backend Lead | Before Prod | `OPEN` |
| `VULN-002` | **HIGH** | `rids_backend` HTTP parser | `@nestjs/platform-express`, `body-parser`, `multer` high advisories | Upgrade NestJS Express stack & pin patched `multer`/`body-parser` | Backend Lead | Before Prod | `OPEN` |
| `VULN-003` | **HIGH** | `rids_admin` CSS toolchain | `postcss` high advisory in `npm audit --omit=dev` | Upgrade `next` / `postcss` and re-verify `npm run build` | Frontend Lead | Before Prod | `OPEN` |
| `VULN-004` | **HIGH** | Cluster 1 Atlas (`zv74rry`) | Connection rejected from `223.238.131.103` due to Atlas IP Access List | Configure VPC PrivateLink / strict production egress IP allowlist | Infra Lead | Before Prod | `OPEN` |
| `VULN-005` | **HIGH** | External VAPT | Independent penetration test (API, Mobile APK, Infra) not yet conducted | Engage CERT-In empanelled auditor with written scope & verify retest | CISO | Before Prod | `PENDING` |
| `VULN-006` | **MEDIUM** | NTP / Chrony Host Sync | Live UDP NTP verification implemented, host-level NIC/NPL chrony peering pending prod cluster | Configure `chrony` against `time.nplindia.org` / NIC servers on K8s nodes | Infra Lead | Before Prod | `OPEN` |
