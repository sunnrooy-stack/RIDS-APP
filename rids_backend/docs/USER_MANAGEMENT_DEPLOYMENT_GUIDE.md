# RIDS Captain — User Management Backend Deployment & Capacity Guide

## 1. Two-Database Separation (`rids_user_db` & `rids_security_db`)
Configure distinct MongoDB Atlas least-privilege URIs and credentials:
- `USER_MONGODB_URI` (`USER_MONGODB_DB_NAME=rids_user_db`): stores the 11 user-management collections (`users`, `user_profiles`, `user_devices`, `user_sessions`, `user_preferences`, `user_addresses`, `user_activity`, `user_roles`, `user_permissions`, `user_settings`, `user_status_history`).
- `SECURITY_MONGODB_URI` (`SECURITY_MONGODB_DB_NAME=rids_security_db`): stores the 10 isolated security collections (`user_security_events`, `user_login_attempts`, `user_block_records`, `user_device_risk`, `user_ip_history`, `user_access_logs`, `user_audit_logs`, `suspicious_user_activity`, `user_rate_limit_events`, `security_incidents`).

In `NODE_ENV=production`, startup enforces `USER_MONGODB_URI !== SECURITY_MONGODB_URI` and rejects connections to customer/admin DBs.

## 2. Running Locally & Scaling with Docker / Nginx LB
```bash
npm run build
docker compose -f docker-compose.scale.yml up -d --build
```
Nginx Load Balancer (`infra/gateway/nginx-lb.conf`) distributes traffic via `least_conn` across multiple NestJS `user-platform.main.js` instances with health checks and 1 MB payload caps.

## 3. Kubernetes Horizontal Pod Autoscaler
Apply `infra/k8s/user-platform-hpa.yaml` to run 4–60 pods with zone anti-affinity, readiness/liveness probes, `PodDisruptionBudget` (`minAvailable: 2`), and HPA triggers on CPU (60%), Memory (75%), and `rids_http_requests_per_second`.

## 4. Load Testing (`1,000 -> 2,000 -> 5,000 RPS`)
Run k6 against a staged cluster (never unapproved production targets):
```bash
k6 run -e BASE_URL=http://127.0.0.1:8080/api/v1 k6/user-platform-load.js
```
**Verification Honesty Note:** Automated NestJS integration tests (`test/user-platform.spec.ts`) verify functional correctness, dual-DB isolation, Redis Lua rate limiting, refresh rotation, and admin suspend/restore. Sustained 1,000 / 2,000 / 5,000 RPS claims must only be made after running `k6/user-platform-load.js` against the target multi-node Kubernetes/Redis/Atlas environment and capturing P50/P95/P99 and error-rate telemetry.
