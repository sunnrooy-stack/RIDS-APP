import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import '../../core/config/api_endpoints.dart';
import '../../core/network/api_client.dart';

class CaptainPushService {
  final CaptainApiClient apiClient;
  bool _initialized = false;

  CaptainPushService({required this.apiClient});

  Future<void> initialize() async {
    if (_initialized) return;
    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await _sync(token);
      }
      messaging.onTokenRefresh.listen(_sync);
      _initialized = true;
    } catch (e) {
      debugPrint('Captain FCM init skipped until Firebase configured: $e');
    }
  }

  Future<void> _sync(String token) async {
    try {
      await apiClient.patch(
        CaptainEndpoints.profile,
        data: {'fcmToken': token},
      );
    } catch (_) {}
  }
}
