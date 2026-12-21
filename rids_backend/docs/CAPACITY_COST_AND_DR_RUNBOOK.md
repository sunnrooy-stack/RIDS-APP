# Capacity Planning, Cloud Cost Estimation & Disaster Recovery Runbook

## 1. Recovery Objectives & Failover Targets
- **RPO (Recovery Point Objective)**: `<= 5 seconds` (MongoDB Atlas Continuous Backup Point-in-Time Recovery + `w: majority` replica sets across 3 AZs + multi-AZ Kafka RF=3).
- **RTO (Recovery Time Objective)**: `<= 60 seconds` for single-AZ/node failure (automatic Atlas primary election < 10s; K8s HPA pod reschedule < 25s); `<= 5 minutes` for full regional DNS failover (`ap-south-1` -> `ap-south-2`).

---

## 2. Progressive Capacity Sizing Estimates (Planning Reference Only — Verify via k6)

| Tier | Target RPS | Est. NestJS Pods (2vCPU/2GB) | Redis Cluster Shards | MongoDB Atlas Tier | Kafka Brokers | Est. Monthly Infra (INR Approx) |
|---|---|---|---|---|---|---|
| **Tier 1 (Launch)** | 1,000 – 10,000 RPS | 8 – 24 pods | 3 shards (cache.r6g.large) | M30 Replica Set | 3 brokers | ₹1.8L – ₹4.2L / mo |
| **Tier 2 (Metro Scale)** | 50,000 – 100,000 RPS | 60 – 140 pods | 6 shards (cache.r6g.xlarge) | M50 Sharded (3 shards) | 6 brokers | ₹12L – ₹25L / mo |
| **Tier 3 (National Scale)** | 250,000 – 1,000,000 RPS | 400 – 1,200 pods (Multi-region) | 18+ shards (3 regions TLS) | M80/M140 Sharded (8–12 shards + NVMe) | 15–24 brokers | ₹85L – ₹2.4Cr+ / mo |

*Actual figures depend on GPS ping interval, payload sizes, and Atlas NVMe IOPS measured during authorized progressive k6 runs.*

---

## 3. Incident & Ransomware Disaster Recovery Runbook
1. **Detection**: Prometheus alerts (`prometheus-alerts.yml`) or `security_incidents` trigger 6-hour CERT-In SLA timer.
2. **Containment**: Revoke compromised service credentials (`rids_captain_svc`), switch Kong Gateway to read-only emergency mode if needed, preserve immutable `captain_audit_logs`.
3. **Recovery**: `rids_captain_backup` account restores from immutable Atlas Continuous PITR snapshot or AES-256 encrypted dump (`scripts/backup-restore.ps1`), verifies SHA-256 checksums, rotates KMS KEK (`rotateMasterKey`), and validates zero data corruption before re-enabling writes.
