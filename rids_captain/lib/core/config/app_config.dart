import 'package:flutter_dotenv/flutter_dotenv.dart';

class AppConfig {
  AppConfig._();

  static String get apiBaseUrl =>
      dotenv.maybeGet('RIDS_API_BASE_URL')?.trim().isNotEmpty == true
          ? dotenv.get('RIDS_API_BASE_URL').trim()
          : 'http://10.251.115.156:3000/api/v1';

  static String get wsUrl =>
      dotenv.maybeGet('RIDS_WS_URL')?.trim().isNotEmpty == true
          ? dotenv.get('RIDS_WS_URL').trim()
          : 'http://10.251.115.156:3000/ws';

  static String get googleMapsApiKey =>
      dotenv.maybeGet('GOOGLE_MAPS_API_KEY')?.trim() ?? '';

  static String get paymentMode =>
      dotenv.maybeGet('PAYMENT_MODE')?.trim().toLowerCase() ?? 'sandbox';

  static String get razorpayKeyId =>
      dotenv.maybeGet('RAZORPAY_KEY_ID')?.trim() ?? '';

  static String get safetySupportPhone =>
      dotenv.maybeGet('SAFETY_SUPPORT_PHONE')?.trim().isNotEmpty == true
          ? dotenv.get('SAFETY_SUPPORT_PHONE').trim()
          : '+911800000743';
}
