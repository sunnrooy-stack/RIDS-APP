import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import '../../core/constants/api_endpoints.dart';
import '../../core/network/api_client.dart';

class PushNotificationService {
  final ApiClient apiClient;
  bool _initialized = false;

  PushNotificationService({required this.apiClient});

  Future<void> initialize() async {
    if (_initialized) return;
    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await _syncToken(token);
      }
      messaging.onTokenRefresh.listen(_syncToken);
      FirebaseMessaging.onMessage.listen((message) {
        debugPrint(
          'RIDS FCM foreground notification: ${message.notification?.title}',
        );
      });
      _initialized = true;
    } catch (e) {
      // Gracefully continue when google-services.json is not yet configured in local dev
      debugPrint('FCM initialization skipped (configure Firebase for push): $e');
    }
  }

  Future<void> _syncToken(String token) async {
    try {
      await apiClient.patch(
        ApiEndpoints.customerProfile,
        data: {'fcmToken': token},
      );
    } catch (_) {}
  }
}
