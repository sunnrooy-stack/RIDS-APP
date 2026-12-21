# RIDS Backend (NestJS + Socket.IO + SQLite)

Central backend powering the **RIDS Customer App** and **RIDS Driver App** across India.

## Features Implemented
- **OTP Authentication & JWT Sessions** (`POST /api/v1/auth/send-otp`, `verify-otp`, `refresh`, `logout`) with salted OTP hashes, resend cooldowns, max-attempt lockouts, session revocation, and configurable OTP adapters (`sandbox`, `msg91`, `twilio`).
- **Customer Profile, Saved Places & Emergency Contacts** (`/api/v1/customer/*`).
- **Driver App Integration & Live Discovery** (`POST /api/v1/driver/register`, `POST /api/v1/driver/location`, `GET /api/v1/drivers/nearby`) — returns only real online drivers sharing GPS (never invents fake drivers).
- **Booking & Strict 8-State Machine** (`POST /api/v1/trips/estimate`, `POST /api/v1/trips`, `GET /api/v1/trips/:id`, `POST /api/v1/trips/:id/cancel`, `GET /api/v1/trips/history`, `POST /api/v1/driver/trips/:id/accept`, `POST /api/v1/driver/trips/:id/status`) with duplicate booking prevention and idempotency keys.
- **Payments & Server-Side Verification** (`POST /api/v1/payments/create`, `verify`, `history`, `:id/receipt`) supporting UPI, Cash, Online, Card with Razorpay API + HMAC-SHA256 signature verification.
- **Offers & Referrals** (`GET /api/v1/offers`, `POST /api/v1/offers/apply`).
- **Ratings, Safety SOS, Live Share Links, Support Tickets, Notifications** (`/api/v1/ratings`, `/api/v1/safety/sos`, `/api/v1/safety/share/:shareToken`, `/api/v1/support/tickets`, `/api/v1/notifications`).
- **Real-Time WebSocket Gateway (`/ws`)** for live driver GPS updates, trip assignments, status transitions, and customer-driver chat.

## Setup & Run

```bash
cd rids_backend
cp .env.example .env
npm install
npm run typecheck
npm run build
npm test
npm run start:dev
```

For local Flutter Android Emulator testing with sandbox OTP visible in logs/dev hint:
Set `OTP_EXPOSE_IN_SANDBOX=true` in `.env` (never enable this in production).
