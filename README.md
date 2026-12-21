# RIDS-APP

**RIDS — YOUR CITY. YOUR RIDE. YOUR FREEDOM.**

Complete Indian ride-hailing platform monorepo containing:
- **`rids_customer_app/`** — RIDS Customer Android App (Flutter, Riverpod, GoRouter, Google Maps, Razorpay, Fast2SMS OTP, DPDP Rights)
- **`rids_captain/`** — RIDS Captain Driver App (Bike, Auto, Mini Cab, Sedan, SUV; Opt-in Smart Auto-Accept, Subscriptions, Wallet, DPDP Rights)
- **`rids_admin/`** — RIDS Admin Panel (Next.js dark glassmorphism dashboard, Fleet Monitoring, RBAC/MFA, Finance, India DPDP & CERT-In Compliance)
- **`rids_backend/`** — RIDS Distributed NestJS Backend (REST + Socket.IO, isolated MongoDB databases `rids_captain_db` / `rids_user_db` / `rids_security_db`, Redis Cluster Lua rate limiting, Kafka streaming, KMS envelope encryption, k6 load tests)
- **`legal_and_compliance/`** — Draft Indian Privacy Policy, Customer Terms, Captain Agreement, Master DPA & Vendor Schedules, CERT-In 6h SOP, Security Audit Baseline, Gap Assessment & Remediation Plan
