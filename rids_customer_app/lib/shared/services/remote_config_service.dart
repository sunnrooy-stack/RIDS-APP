import 'dart:async';
import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/constants/api_endpoints.dart';
import '../../core/network/api_client.dart';
import '../../core/network/socket_service.dart';
import 'app_providers.dart';

class RemoteConfigState {
  final String configVersion;
  final String updatedAt;
  final bool maintenanceMode;
  final bool customerBookingEnabled;
  final bool forceUpdate;
  final String latestVersion;
  final String updateMessage;
  final String safetyPhone;
  final bool isRefreshing;
  final bool fromCache;

  const RemoteConfigState({
    this.configVersion = 'default',
    this.updatedAt = '',
    this.maintenanceMode = false,
    this.customerBookingEnabled = true,
    this.forceUpdate = false,
    this.latestVersion = '1.0.0',
    this.updateMessage = '',
    this.safetyPhone = '+911800000743',
    this.isRefreshing = false,
    this.fromCache = false,
  });

  factory RemoteConfigState.fromJson(
    Map<String, dynamic> json, {
    bool fromCache = false,
  }) {
    final versions = (json['appVersions'] as Map?) ?? {};
    final features = (json['features'] as Map?) ?? {};
    final support = (json['support'] as Map?) ?? {};
    return RemoteConfigState(
      configVersion: json['configVersion'] as String? ?? 'default',
      updatedAt: json['updatedAt'] as String? ?? '',
      maintenanceMode: features['maintenanceMode'] == true,
      customerBookingEnabled: features['customerBookingEnabled'] != false,
      forceUpdate: versions['forceUpdateCustomer'] == true,
      latestVersion: versions['latestCustomerVersion'] as String? ?? '1.0.0',
      updateMessage: versions['updateMessage'] as String? ?? '',
      safetyPhone: support['safetyPhone'] as String? ?? '+911800000743',
      fromCache: fromCache,
    );
  }

  RemoteConfigState copyWith({bool? isRefreshing}) => RemoteConfigState(
        configVersion: configVersion,
        updatedAt: updatedAt,
        maintenanceMode: maintenanceMode,
        customerBookingEnabled: customerBookingEnabled,
        forceUpdate: forceUpdate,
        latestVersion: latestVersion,
        updateMessage: updateMessage,
        safetyPhone: safetyPhone,
        isRefreshing: isRefreshing ?? this.isRefreshing,
        fromCache: fromCache,
      );
}

final remoteConfigProvider =
    StateNotifierProvider<RemoteConfigNotifier, RemoteConfigState>((ref) {
  final notifier = RemoteConfigNotifier(
    apiClient: ref.read(apiClientProvider),
    socketService: ref.read(socketServiceProvider),
  );
  ref.onDispose(notifier.disposeListeners);
  return notifier;
});

class RemoteConfigNotifier extends StateNotifier<RemoteConfigState> {
  static const _cacheKey = 'rids_customer_remote_config_v1';
  final ApiClient apiClient;
  final SocketService socketService;
  StreamSubscription<Map<String, dynamic>>? _wsSub;

  RemoteConfigNotifier({
    required this.apiClient,
    required this.socketService,
  }) : super(const RemoteConfigState()) {
    _loadCacheAndRefresh();
    _wsSub = socketService.configUpdatedStream.listen((_) {
      refresh(force: true);
    });
  }

  Future<void> _loadCacheAndRefresh() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw != null && raw.isNotEmpty) {
        final map = jsonDecode(raw) as Map<String, dynamic>;
        state = RemoteConfigState.fromJson(map, fromCache: true);
      }
    } catch (_) {}
    await refresh();
  }

  Future<void> refresh({bool force = false}) async {
    if (state.isRefreshing && !force) return;
    state = state.copyWith(isRefreshing: true);
    try {
      final res = await apiClient.get(ApiEndpoints.remoteConfig);
      final incomingVersion = res['configVersion'] as String? ?? 'default';
      final prefs = await SharedPreferences.getInstance();
      if (force || incomingVersion != state.configVersion || state.fromCache) {
        await prefs.setString(_cacheKey, jsonEncode(res));
        state = RemoteConfigState.fromJson(res, fromCache: false);
      } else {
        state = state.copyWith(isRefreshing: false);
      }
    } catch (_) {
      state = state.copyWith(isRefreshing: false);
    }
  }

  void disposeListeners() {
    _wsSub?.cancel();
  }
}
