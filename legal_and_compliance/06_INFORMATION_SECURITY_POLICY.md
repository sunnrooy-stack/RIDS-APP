# RIDS INDIA — INFORMATION SECURITY POLICY

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-POL-006 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending CISO Sign-Off]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Information Security & Platform Architecture |
| **Approval Status** | `DRAFT — LEGAL & CISO REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (IT Act Sec 43A, DPDP Rules 2025, CERT-In 2022) |
| **Review Schedule** | Semi-annual |

---

## Core Security Controls
1. **Zero-Trust & Separation:** Separate `rids_captain_db`, `rids_user_db`, and `rids_security_db` MongoDB databases (`ap-south-1`), least-privilege DB service accounts, zero direct MongoDB access from mobile apps.
2. **Encryption & Key Management:** TLS 1.2+/1.3 in transit; KMS envelope encryption (`AES-256-GCM`) wrapping per-record DEKs with KEK rotation (`kek_v1` -> `kek_v2`); HMAC-SHA256 blind indexes; `scrypt` / PBKDF2 password & SHA-256 token hashing.
3. **API & Abuse Protection:** Helmet security headers, strict CORS allowlists in production (`resolveCorsOriginConfig`), constant-time API key comparison (`constantTimeEqual`), global `NoSqlSanitizationPipe`, atomic Redis Lua Token Bucket & Sliding Window rate limiters across User/IP/Device/Endpoint, anti-replay nonces, and load shedding under overload.
4. **Access Control & Sessions:** Role-based Admin RBAC + TOTP MFA; Customer/Captain isolation preventing cross-driver/cross-customer IDOR; short-lived JWTs + rotating refresh tokens with automatic reuse-theft revocation (`logout-all`).
5. **Backups & DR:** Encrypted automated backups, PITR, isolated restore credentials, and periodic recovery drills.
