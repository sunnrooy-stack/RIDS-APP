# RIDS CAPTAIN (Android Driver App)

**RIDS CAPTAIN — DRIVE SMARTER. EARN MORE.**
*ONE PLATFORM. MILLIONS OF POSSIBILITIES.*

Official Android driver application for Bike, Auto, Mini Cab, Sedan, and SUV captains on the RIDS Mobility platform in India.

## Features
- **Driver Auth & KYC Onboarding**: `+91` OTP login, full KYC & vehicle registration (Driving Licence, PAN, RC, Insurance, Fitness/Permit), verification status gates (`PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`).
- **Online/Offline & Live Dispatch**: Eligibility-checked `GO ONLINE`, live GPS sharing while active, full-screen incoming ride request with countdown timer, accept/reject with backend atomic duplicate-assignment protection.
- **Smart Auto-Accept (RIDS Only)**: OFF by default, requires explicit driver consent, configurable filters (min/max trip KM, min fare ₹, max pickup distance, preferred pickup/drop areas, working zone, vehicle category).
- **Navigation & Trip Execution**: Pickup/drop Google Maps & Directions integration, OTP trip start verification, live Socket.IO chat, customer call, trip completion.
- **Earnings, Wallet & Subscriptions**: Backend-verified INR financial ledger, 7-day earnings graph, statements, `FREE` (₹0), `DAILY PRO` (₹19/day), and `MONTHLY PRO` (₹570/30 days) plans via Razorpay / sandbox verification.
- **Safety, Support & Notifications**: Driver SOS desk alerts, incident reporting, support tickets, FCM push notifications, English & Hindi support.

## Setup, Test & Build APK

```bash
cd rids_captain
cp .env.example .env
flutter pub get
flutter analyze
flutter test
flutter build apk --release
```

Output APK: `build/app/outputs/flutter-apk/app-release.apk`
