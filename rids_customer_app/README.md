# RIDS Customer App (Flutter Android)

**RIDS — YOUR CITY. YOUR RIDE. YOUR FREEDOM.**
Premium black-and-white + neon green (`#00E676`) Android ride-booking application for **Bike, Auto, Mini Cab, Sedan, and SUV** rides in India.

## Architecture
Clean Architecture + Feature-based structure using **Riverpod**, **GoRouter**, **Dio**, **Socket.IO**, **Google Maps Flutter**, **Geolocator**, **Razorpay Flutter**, and **Firebase Cloud Messaging**.

## Prerequisites
1. Install **Flutter SDK (>= 3.22 / Dart >= 3.4)** and add `flutter/bin` to your `PATH`.
2. Install **Android Studio / Android SDK (API 34)** and Java 17.
3. Start the RIDS backend (`../rids_backend`).

## Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Update `.env`:
   - `RIDS_API_BASE_URL=http://10.0.2.2:3000/api/v1` (Android Emulator) or your machine/server LAN/HTTPS URL.
   - `RIDS_WS_URL=http://10.0.2.2:3000/ws`
   - `GOOGLE_MAPS_API_KEY=<your-google-maps-key>` (enable Maps SDK for Android, Places API, Directions API, Geocoding API).
   - `PAYMENT_MODE=sandbox` and `RAZORPAY_KEY_ID=rzp_test_...` (never put Razorpay secret in the Flutter app).
3. For Firebase Cloud Messaging push notifications, place your `google-services.json` in `android/app/google-services.json`.

## Run, Test & Build Android APK

```bash
cd rids_customer_app
flutter pub get
flutter analyze
flutter test
```

### Build Release / Debug APK
```bash
flutter build apk --release
```
Output APK path:
`build/app/outputs/flutter-apk/app-release.apk`

### Verify APK on Connected Android Device or Emulator
```bash
adb devices
adb install -r build/app/outputs/flutter-apk/app-release.apk
```
