# RIDS Admin Panel

**CONTROL YOUR RIDES. GROW YOUR BUSINESS.**

Enterprise SaaS web administration dashboard for **RIDS** (Bike, Auto, Mini Cab, Sedan, SUV), built with Next.js 15, TypeScript, Tailwind CSS, Recharts, and Socket.IO, connected directly to the shared RIDS NestJS backend (`/api/v1/admin/*` and `/ws`).

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons, Recharts, Socket.IO Client
- **Backend**: Shared RIDS NestJS API (`../rids_backend`) with RBAC guards, TOTP 2FA MFA, account lockout, immutable audit logs, and dual-approval payouts
- **Storage Note**: The shared backend currently runs on Node.js built-in SQLite (`node:sqlite`) for local/Windows compatibility without requiring external PostgreSQL/PostGIS/Redis services; production deployments can swap `DatabaseService` to PostgreSQL/PostGIS + Redis.

## Roles & Permissions

- `SUPER_ADMIN`: Full platform control, cities, finance, admin users, system settings
- `CITY_ADMIN`: Assigned city scope (local drivers, customers, bookings, reports)
- `OPERATIONS_MANAGER`: Live monitoring, driver availability, trip/dispatch ops
- `FINANCE_MANAGER`: Payments, refunds, payouts, revenue, financial reports
- `CUSTOMER_SUPPORT`: Customers, bookings, support tickets
- `COMPLIANCE_OFFICER`: Driver documents, vehicles, state regulatory compliance

## Environment Setup

Copy `.env.example` to `.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3000/api/v1
NEXT_PUBLIC_WS_URL=http://127.0.0.1:3000
NEXT_PUBLIC_GOOGLE_MAPS_KEY=
```

Secrets never belong in `NEXT_PUBLIC_*` frontend variables.

## Running Locally

1. Start the RIDS backend on port `3000` (`../rids_backend`):
   ```bash
   cd ../rids_backend
   npm run build
   node dist/main.js
   ```
2. Start the RIDS Admin Panel on port `3001`:
   ```bash
   cd ../rids_admin
   npm install
   npm run dev
   ```
3. Open `http://127.0.0.1:3001/login`.
   - Default development Super Admin: `superadmin@rids.in` / `RidsAdmin@2026!` (override via `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` on the backend; enable TOTP 2FA from **Admin Users** or **Settings**).

## Verification & Testing

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Docker Build

```bash
docker build -t rids-admin .
docker run -p 3001:3001 -e NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:3000/api/v1 rids-admin
```

## Incomplete / External Integration Notes

- **Google Maps**: Live Monitoring uses an interactive vector telemetry grid by default and supports optional Google Maps JS visualization when `NEXT_PUBLIC_GOOGLE_MAPS_KEY` is configured.
- **Payment Gateway / FCM**: Sandbox adapters are configured on the backend; live Razorpay/Cashfree webhook keys and Firebase Admin SDK credentials are configured via backend `.env`.
