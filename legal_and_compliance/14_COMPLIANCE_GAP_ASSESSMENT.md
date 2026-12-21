# RIDS INDIA — COMPLIANCE GAP ASSESSMENT

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-GAP-014 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `2026-12-21` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Compliance, Security & Legal |
| **Approval Status** | `ACTIVE GAP TRACKER — REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India |
| **Review Schedule** | Bi-weekly until production launch |

---

## Identified Gaps Between Current Build & Production Launch Readiness

| Gap ID | Area | Current State | Target Production State | Severity |
|---|---|---|---|---|
| `GAP-01` | **Dependency CVEs** | `rids_backend` has 12 runtime advisories (`3 Critical, 3 High`); `rids_admin` has 2 (`1 High`) | Zero unmitigated Critical/High CVEs in runtime `npm audit --omit=dev` | **CRITICAL** |
| `GAP-02` | **Independent VAPT** | Internal automated security tests pass (`37/37`), no external pentest yet | Written-scope VAPT by CERT-In empanelled auditor + zero unresolved Critical/High | **HIGH** |
| `GAP-03` | **Primary MongoDB Cluster Whitelist & CSFLE** | Cluster 2 (`rids_security_db`) live; Cluster 1 (`zv74rry`) blocked on `223.238.131.103`; KMS runs local env KEKs | PrivateLink/VPC peering on both clusters + Cloud KMS (AWS/GCP KMS) + Atlas PITR | **HIGH** |
| `GAP-04` | **Vendor DPAs & Google Maps/Razorpay Prod** | Fast2SMS live keys active; Maps/Razorpay in placeholder/sandbox; DPAs in draft | Executed DPAs, Google Maps key package/IP locked, Razorpay production webhook secret | **HIGH** |
| `GAP-05` | **State Aggregator Licences** | Technical city regulatory lock (`regulatory_verified=0`) active | Valid State Transport Department licences uploaded & counsel-verified before activating any city | **CRITICAL** |
| `GAP-06` | **Counsel Review & Children's Verification** | All 15 legal drafts & age-check APIs built | Signed-off Indian counsel approval, DPO appointment, DigiLocker/verifiable minor consent hook | **HIGH** |
| `GAP-07` | **Sustained Load Validation** | k6 script (`1,000 -> 2,000 -> 5,000 RPS`) written; not yet executed at scale | Documented k6 run passing SLA on multi-pod K8s + Redis Cluster + Atlas | **MEDIUM** |
