import 'dart:async';
import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/config/api_endpoints.dart';
import '../../core/network/api_client.dart';
import '../../core/network/socket_service.dart';
import 'captain_providers.dart';

class CaptainRemoteConfigState {
  final String configVersion;
  final String updatedAt;
  final int idleIntervalSec;
  final int activeRideIntervalSec;
  final int minDistanceMeters;
  final int staleLocationThresholdSec;
  final bool maintenanceMode;
  final bool forceUpdate;
  final String latestVersion;
  final String updateMessage;
  final bool isRefreshing;
  final bool fromCache;

  const CaptainRemoteConfigState({
    this.configVersion = 'default',
    this.updatedAt = '',
    this.idleIntervalSec = 12,
    this.activeRideIntervalSec = 5,
    this.minDistanceMeters = 15,
    this.staleLocationThresholdSec = 90,
    this.maintenanceMode = false,
    this.forceUpdate = false,
    this.latestVersion = '1.0.0',
    this.updateMessage = '',
    this.isRefreshing = false,
    this.fromCache = false,
  });

  factory CaptainRemoteConfigState.fromJson(
    Map<String, dynamic> json, {
    bool fromCache = false,
  }) {
    final versions = (json['appVersions'] as Map?) ?? {};
    final features = (json['features'] as Map?) ?? {};
    final tracking = (json['tracking'] as Map?) ?? {};
    return CaptainRemoteConfigState(
      configVersion: json['configVersion'] as String? ?? 'default',
      updatedAt: json['updatedAt'] as String? ?? '',
      idleIntervalSec: (tracking['captainIdleIntervalSec'] as num? ?? 12)
          .toInt()
          .clamp(5, 120),
      activeRideIntervalSec:
          (tracking['captainActiveRideIntervalSec'] as num? ?? 5)
              .toInt()
              .clamp(3, 60),
      minDistanceMeters: (tracking['captainMinDistanceMeters'] as num? ?? 15)
          .toInt()
          .clamp(5, 200),
      staleLocationThresholdSec:
          (tracking['staleLocationThresholdSec'] as num? ?? 90)
              .toInt()
              .clamp(30, 600),
      maintenanceMode: features['maintenanceMode'] == true,
      forceUpdate: versions['forceUpdateCaptain'] == true,
      latestVersion: versions['latestCaptainVersion'] as String? ?? '1.0.0',
      updateMessage: versions['updateMessage'] as String? ?? '',
      fromCache: fromCache,
    );
  }

  CaptainRemoteConfigState copyWith({bool? isRefreshing}) =>
      CaptainRemoteConfigState(
        configVersion: configVersion,
        updatedAt: updatedAt,
        idleIntervalSec: idleIntervalSec,
        activeRideIntervalSec: activeRideIntervalSec,
        minDistanceMeters: minDistanceMeters,
        staleLocationThresholdSec: staleLocationThresholdSec,
        maintenanceMode: maintenanceMode,
        forceUpdate: forceUpdate,
        latestVersion: latestVersion,
        updateMessage: updateMessage,
        isRefreshing: isRefreshing ?? this.isRefreshing,
        fromCache: fromCache,
      );
}

final captainRemoteConfigProvider =
    StateNotifierProvider<CaptainRemoteConfigNotifier, CaptainRemoteConfigState>(
        (ref) {
  final notifier = CaptainRemoteConfigNotifier(
    apiClient: ref.read(captainApiClientProvider),
    socketService: ref.read(captainSocketProvider),
  );
  ref.onDispose(notifier.disposeListeners);
  return notifier;
});

class CaptainRemoteConfigNotifier
    extends StateNotifier<CaptainRemoteConfigState> {
  static const _cacheKey = 'rids_captain_remote_config_v1';
  final CaptainApiClient apiClient;
  final CaptainSocketService socketService;
  StreamSubscription<Map<String, dynamic>>? _wsSub;

  CaptainRemoteConfigNotifier({
    required this.apiClient,
    required this.socketService,
  }) : super(const CaptainRemoteConfigState()) {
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
        state = CaptainRemoteConfigState.fromJson(map, fromCache: true);
      }
    } catch (_) {}
    await refresh();
  }

  Future<void> refresh({bool force = false}) async {
    if (state.isRefreshing && !force) return;
    state = state.copyWith(isRefreshing: true);
    try {
      final res = await apiClient.get(CaptainEndpoints.remoteConfig);
      final incomingVersion = res['configVersion'] as String? ?? 'default';
      final prefs = await SharedPreferences.getInstance();
      if (force || incomingVersion != state.configVersion || state.fromCache) {
        await prefs.setString(_cacheKey, jsonEncode(res));
        state = CaptainRemoteConfigState.fromJson(res, fromCache: false);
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
