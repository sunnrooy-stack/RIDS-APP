import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/config/api_endpoints.dart';
import '../../core/location/location_service.dart';
import '../../core/network/api_client.dart';
import '../../core/network/socket_service.dart';
import '../../core/security/token_storage.dart';
import '../models/captain_models.dart';
import 'push_service.dart';

final captainTokenStorageProvider =
    Provider<CaptainTokenStorage>((ref) => CaptainTokenStorage());

final captainLocationServiceProvider =
    Provider<CaptainLocationService>((ref) => CaptainLocationService());

final Provider<CaptainApiClient> captainApiClientProvider =
    Provider<CaptainApiClient>((ref) {
  return CaptainApiClient(
    tokenStorage: ref.read(captainTokenStorageProvider),
    onSessionExpired: () {
      ref.read(captainAuthProvider.notifier).handleSessionExpired();
    },
  );
});

final captainSocketProvider = Provider<CaptainSocketService>((ref) {
  final service = CaptainSocketService(
    tokenStorage: ref.read(captainTokenStorageProvider),
  );
  ref.onDispose(service.dispose);
  return service;
});

final captainPushProvider = Provider<CaptainPushService>((ref) {
  return CaptainPushService(apiClient: ref.read(captainApiClientProvider));
});

final captainLanguageProvider =
    StateNotifierProvider<CaptainLanguageNotifier, String>((ref) {
  return CaptainLanguageNotifier(
    tokenStorage: ref.read(captainTokenStorageProvider),
    apiClient: ref.read(captainApiClientProvider),
  );
});

class CaptainLanguageNotifier extends StateNotifier<String> {
  final CaptainTokenStorage tokenStorage;
  final CaptainApiClient apiClient;

  CaptainLanguageNotifier({required this.tokenStorage, required this.apiClient})
      : super('en') {
    _load();
  }

  Future<void> _load() async {
    state = await tokenStorage.getLanguageCode();
  }

  Future<void> setLanguage(String code, {bool sync = true}) async {
    state = code;
    await tokenStorage.setLanguageCode(code);
    if (sync) {
      try {
        await apiClient.patch(CaptainEndpoints.profile, data: {'language': code});
      } catch (_) {}
    }
  }
}

enum CaptainAuthStatus { unknown, unauthenticated, needsOnboarding, authenticated }

class CaptainAuthState {
  final CaptainAuthStatus status;
  final DriverProfile? profile;
  final bool isLoading;
  final String? error;
  final String? pendingChallengeId;
  final String? pendingPhone;
  final String? otpProvider;
  final int resendAfterSeconds;
  final String? sandboxOtpHint;

  const CaptainAuthState({
    this.status = CaptainAuthStatus.unknown,
    this.profile,
    this.isLoading = false,
    this.error,
    this.pendingChallengeId,
    this.pendingPhone,
    this.otpProvider,
    this.resendAfterSeconds = 30,
    this.sandboxOtpHint,
  });

  CaptainAuthState copyWith({
    CaptainAuthStatus? status,
    DriverProfile? profile,
    bool? isLoading,
    String? error,
    String? pendingChallengeId,
    String? pendingPhone,
    String? otpProvider,
    bool clearOtpProvider = false,
    int? resendAfterSeconds,
    String? sandboxOtpHint,
    bool clearSandboxOtpHint = false,
  }) {
    return CaptainAuthState(
      status: status ?? this.status,
      profile: profile ?? this.profile,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      pendingChallengeId: pendingChallengeId ?? this.pendingChallengeId,
      pendingPhone: pendingPhone ?? this.pendingPhone,
      otpProvider:
          clearOtpProvider ? null : (otpProvider ?? this.otpProvider),
      resendAfterSeconds: resendAfterSeconds ?? this.resendAfterSeconds,
      sandboxOtpHint: clearSandboxOtpHint
          ? null
          : (sandboxOtpHint ?? this.sandboxOtpHint),
    );
  }
}

final StateNotifierProvider<CaptainAuthNotifier, CaptainAuthState>
    captainAuthProvider =
    StateNotifierProvider<CaptainAuthNotifier, CaptainAuthState>((ref) {
  return CaptainAuthNotifier(
    apiClient: ref.read(captainApiClientProvider),
    tokenStorage: ref.read(captainTokenStorageProvider),
    socketService: ref.read(captainSocketProvider),
    pushService: ref.read(captainPushProvider),
    languageNotifier: ref.read(captainLanguageProvider.notifier),
  );
});

class CaptainAuthNotifier extends StateNotifier<CaptainAuthState> {
  final CaptainApiClient apiClient;
  final CaptainTokenStorage tokenStorage;
  final CaptainSocketService socketService;
  final CaptainPushService pushService;
  final CaptainLanguageNotifier languageNotifier;

  CaptainAuthNotifier({
    required this.apiClient,
    required this.tokenStorage,
    required this.socketService,
    required this.pushService,
    required this.languageNotifier,
  }) : super(const CaptainAuthState());

  Future<void> checkSession() async {
    final token = await tokenStorage.getAccessToken();
    if (token == null || token.isEmpty) {
      state = const CaptainAuthState(status: CaptainAuthStatus.unauthenticated);
      return;
    }
    try {
      final json = await apiClient.get(CaptainEndpoints.profile);
      final profile = DriverProfile.fromJson(json);
      await languageNotifier.setLanguage(profile.language, sync: false);
      if (profile.isProfileComplete) {
        await socketService.connect();
        await pushService.initialize();
        state = CaptainAuthState(
          status: CaptainAuthStatus.authenticated,
          profile: profile,
        );
      } else {
        state = CaptainAuthState(
          status: CaptainAuthStatus.needsOnboarding,
          profile: profile,
        );
      }
    } catch (_) {
      await tokenStorage.clearTokens();
      state = const CaptainAuthState(status: CaptainAuthStatus.unauthenticated);
    }
  }

  Future<bool> sendOtp(String phone) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res =
          await apiClient.post(CaptainEndpoints.sendOtp, data: {'phone': phone});
      final provider = res['provider'] as String?;
      final resendAfter = (res['resendAfterSeconds'] as num?)?.toInt() ?? 30;
      final hint = res['sandboxOtp'] as String?;
      state = state.copyWith(
        isLoading: false,
        pendingChallengeId: res['challengeId'] as String,
        pendingPhone: res['phone'] as String,
        otpProvider: provider,
        clearOtpProvider: provider == null,
        resendAfterSeconds: resendAfter > 0 ? resendAfter : 30,
        sandboxOtpHint: hint,
        clearSandboxOtpHint: hint == null,
      );
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> verifyOtp(String otp) async {
    if (state.pendingChallengeId == null || state.pendingPhone == null) {
      state = state.copyWith(error: 'Please request OTP first');
      return false;
    }
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        CaptainEndpoints.verifyOtp,
        data: {
          'phone': state.pendingPhone,
          'otp': otp,
          'challengeId': state.pendingChallengeId,
        },
      );
      await tokenStorage.saveTokens(
        accessToken: res['accessToken'] as String,
        refreshToken: res['refreshToken'] as String,
      );
      final profileJson = await apiClient.get(CaptainEndpoints.profile);
      final profile = DriverProfile.fromJson(profileJson);
      final isComplete = profile.isProfileComplete;
      if (isComplete) {
        await socketService.connect();
        await pushService.initialize();
      }
      state = CaptainAuthState(
        status: isComplete
            ? CaptainAuthStatus.authenticated
            : CaptainAuthStatus.needsOnboarding,
        profile: profile,
      );
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> submitRegistration(Map<String, dynamic> payload) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(CaptainEndpoints.register, data: payload);
      final profile = DriverProfile.fromJson(res);
      await socketService.connect();
      await pushService.initialize();
      state = CaptainAuthState(
        status: CaptainAuthStatus.authenticated,
        profile: profile,
      );
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> refreshProfile() async {
    try {
      final res = await apiClient.get(CaptainEndpoints.profile);
      state = state.copyWith(profile: DriverProfile.fromJson(res));
    } catch (_) {}
  }

  Future<bool> sandboxApproveVerification() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        CaptainEndpoints.sandboxVerify,
        data: {'status': 'APPROVED'},
      );
      state = state.copyWith(
        isLoading: false,
        profile: DriverProfile.fromJson(res),
      );
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> toggleOnline(
    bool goOnline, {
    double? lat,
    double? lng,
    String? serviceArea,
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        CaptainEndpoints.availability,
        data: {
          'goOnline': goOnline,
          if (lat != null) 'lat': lat,
          if (lng != null) 'lng': lng,
          if (serviceArea != null) 'serviceArea': serviceArea,
        },
      );
      state = state.copyWith(
        isLoading: false,
        profile: DriverProfile.fromJson(res),
      );
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> logout() async {
    try {
      if (state.profile?.isOnline == true) {
        await apiClient.post(
          CaptainEndpoints.availability,
          data: {'goOnline': false},
        );
      }
      await apiClient.post(CaptainEndpoints.logout);
    } catch (_) {}
    socketService.disconnect();
    await tokenStorage.clearTokens();
    state = const CaptainAuthState(status: CaptainAuthStatus.unauthenticated);
  }

  void handleSessionExpired() {
    socketService.disconnect();
    state = const CaptainAuthState(
      status: CaptainAuthStatus.unauthenticated,
      error: 'Session expired. Please login again.',
    );
  }
}

class DispatchState {
  final List<RideRequestModel> newRequests;
  final RideRequestModel? activeRide;
  final List<RideRequestModel> completedRides;
  final List<RideRequestModel> cancelledRides;
  final bool isLoading;
  final String? error;

  const DispatchState({
    this.newRequests = const [],
    this.activeRide,
    this.completedRides = const [],
    this.cancelledRides = const [],
    this.isLoading = false,
    this.error,
  });

  DispatchState copyWith({
    List<RideRequestModel>? newRequests,
    RideRequestModel? activeRide,
    bool clearActiveRide = false,
    List<RideRequestModel>? completedRides,
    List<RideRequestModel>? cancelledRides,
    bool? isLoading,
    String? error,
  }) {
    return DispatchState(
      newRequests: newRequests ?? this.newRequests,
      activeRide: clearActiveRide ? null : (activeRide ?? this.activeRide),
      completedRides: completedRides ?? this.completedRides,
      cancelledRides: cancelledRides ?? this.cancelledRides,
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

final captainDispatchProvider =
    StateNotifierProvider<CaptainDispatchNotifier, DispatchState>((ref) {
  return CaptainDispatchNotifier(
    apiClient: ref.read(captainApiClientProvider),
    socketService: ref.read(captainSocketProvider),
  );
});

class CaptainDispatchNotifier extends StateNotifier<DispatchState> {
  final CaptainApiClient apiClient;
  final CaptainSocketService socketService;

  CaptainDispatchNotifier({
    required this.apiClient,
    required this.socketService,
  }) : super(const DispatchState());

  Future<void> refreshRequests() async {
    try {
      final res = await apiClient.get(CaptainEndpoints.requests);
      final newReqs = ((res['newRequests'] as List?) ?? [])
          .map((e) => RideRequestModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final active = res['activeRide'] != null
          ? RideRequestModel.fromJson(res['activeRide'] as Map<String, dynamic>)
          : null;
      final completed = ((res['completedRides'] as List?) ?? [])
          .map((e) => RideRequestModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final cancelled = ((res['cancelledRides'] as List?) ?? [])
          .map((e) => RideRequestModel.fromJson(e as Map<String, dynamic>))
          .toList();

      if (active != null) {
        socketService.subscribeToTrip(active.id);
      }

      state = state.copyWith(
        newRequests: newReqs,
        activeRide: active,
        clearActiveRide: active == null,
        completedRides: completed,
        cancelledRides: cancelled,
        error: state.error,
      );
    } catch (_) {}
  }

  Future<bool> acceptRide(String tripId) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(CaptainEndpoints.acceptRequest(tripId));
      final ride = RideRequestModel.fromJson(res);
      socketService.subscribeToTrip(ride.id);
      state = state.copyWith(
        isLoading: false,
        activeRide: ride,
        newRequests: state.newRequests.where((r) => r.id != tripId).toList(),
      );
      return true;
    } on CaptainException catch (e) {
      await refreshRequests();
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> rejectRide(String tripId, {String? reason}) async {
    try {
      await apiClient.post(
        CaptainEndpoints.rejectRequest(tripId),
        data: {if (reason != null) 'reason': reason},
      );
      state = state.copyWith(
        newRequests: state.newRequests.where((r) => r.id != tripId).toList(),
      );
    } catch (_) {}
  }

  Future<bool> transitionTrip(String endpoint, {Map<String, dynamic>? data}) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(endpoint, data: data);
      final updated = RideRequestModel.fromJson(res);
      final isDone = updated.status == 'TRIP_COMPLETED' ||
          updated.status == 'TRIP_CANCELLED';
      state = state.copyWith(
        isLoading: false,
        activeRide: isDone ? null : updated,
        clearActiveRide: isDone,
      );
      if (isDone) await refreshRequests();
      return true;
    } on CaptainException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> sendLocationPing(Position pos) async {
    try {
      await apiClient.post(
        CaptainEndpoints.location,
        data: {
          'lat': pos.latitude,
          'lng': pos.longitude,
          'heading': pos.heading.isFinite && pos.heading >= 0
              ? (pos.heading % 360)
              : 0,
          if (pos.accuracy.isFinite && pos.accuracy >= 0)
            'accuracy': pos.accuracy,
          if (pos.speed.isFinite && pos.speed >= 0) 'speed': pos.speed,
          'recordedAt': pos.timestamp.toUtc().toIso8601String(),
          'activeTripId': state.activeRide?.id,
        },
      );
    } catch (_) {}
  }
}
