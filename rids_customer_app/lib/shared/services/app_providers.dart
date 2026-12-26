import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import '../../core/constants/api_endpoints.dart';
import '../../core/errors/app_exception.dart';
import '../../core/location/location_service.dart';
import '../../core/network/api_client.dart';
import '../../core/network/socket_service.dart';
import '../../core/network/token_storage.dart';
import '../models/rids_models.dart';
import 'push_notification_service.dart';

final tokenStorageProvider = Provider<TokenStorage>((ref) => TokenStorage());

final locationServiceProvider =
    Provider<LocationService>((ref) => LocationService());

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((ref) {
  final tokenStorage = ref.read(tokenStorageProvider);
  return ApiClient(
    tokenStorage: tokenStorage,
    onSessionExpired: () {
      ref.read(authStateProvider.notifier).handleSessionExpired();
    },
  );
});

final socketServiceProvider = Provider<SocketService>((ref) {
  final tokenStorage = ref.read(tokenStorageProvider);
  final service = SocketService(tokenStorage: tokenStorage);
  ref.onDispose(service.dispose);
  return service;
});

final pushNotificationServiceProvider = Provider<PushNotificationService>((ref) {
  return PushNotificationService(apiClient: ref.read(apiClientProvider));
});

final isOnlineProvider = StreamProvider<bool>((ref) async* {
  final connectivity = Connectivity();
  final initial = await connectivity.checkConnectivity();
  yield !initial.contains(ConnectivityResult.none);
  await for (final results in connectivity.onConnectivityChanged) {
    yield !results.contains(ConnectivityResult.none);
  }
});

final languageProvider =
    StateNotifierProvider<LanguageNotifier, String>((ref) {
  return LanguageNotifier(
    tokenStorage: ref.read(tokenStorageProvider),
    apiClient: ref.read(apiClientProvider),
  );
});

class LanguageNotifier extends StateNotifier<String> {
  final TokenStorage tokenStorage;
  final ApiClient apiClient;

  LanguageNotifier({required this.tokenStorage, required this.apiClient})
      : super('en') {
    _load();
  }

  Future<void> _load() async {
    state = await tokenStorage.getLanguageCode();
  }

  Future<void> setLanguage(String code, {bool syncBackend = true}) async {
    state = code;
    await tokenStorage.setLanguageCode(code);
    if (syncBackend) {
      try {
        await apiClient.patch(
          ApiEndpoints.customerProfile,
          data: {'language': code},
        );
      } catch (_) {}
    }
  }
}

enum AuthStatus { unknown, unauthenticated, needsRegistration, authenticated }

class AuthState {
  final AuthStatus status;
  final UserProfile? user;
  final bool isLoading;
  final String? error;
  final String? pendingChallengeId;
  final String? pendingPhone;
  final String? otpProvider;
  final int resendAfterSeconds;
  final String? sandboxOtpHint;

  const AuthState({
    this.status = AuthStatus.unknown,
    this.user,
    this.isLoading = false,
    this.error,
    this.pendingChallengeId,
    this.pendingPhone,
    this.otpProvider,
    this.resendAfterSeconds = 30,
    this.sandboxOtpHint,
  });

  AuthState copyWith({
    AuthStatus? status,
    UserProfile? user,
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
    return AuthState(
      status: status ?? this.status,
      user: user ?? this.user,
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

final StateNotifierProvider<AuthNotifier, AuthState> authStateProvider =
    StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(
    apiClient: ref.read(apiClientProvider),
    tokenStorage: ref.read(tokenStorageProvider),
    socketService: ref.read(socketServiceProvider),
    pushService: ref.read(pushNotificationServiceProvider),
    languageNotifier: ref.read(languageProvider.notifier),
  );
});

class AuthNotifier extends StateNotifier<AuthState> {
  final ApiClient apiClient;
  final TokenStorage tokenStorage;
  final SocketService socketService;
  final PushNotificationService pushService;
  final LanguageNotifier languageNotifier;

  AuthNotifier({
    required this.apiClient,
    required this.tokenStorage,
    required this.socketService,
    required this.pushService,
    required this.languageNotifier,
  }) : super(const AuthState());

  Future<void> checkSession() async {
    final token = await tokenStorage.getAccessToken();
    if (token == null || token.isEmpty) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }

    try {
      final profileJson = await apiClient.get(ApiEndpoints.customerProfile);
      final user = UserProfile.fromJson(profileJson);
      await languageNotifier.setLanguage(user.language, syncBackend: false);
      if (user.isProfileComplete) {
        await socketService.connect();
        await pushService.initialize();
        state = AuthState(status: AuthStatus.authenticated, user: user);
      } else {
        state = AuthState(status: AuthStatus.needsRegistration, user: user);
      }
    } catch (e) {
      await tokenStorage.clearTokens();
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<bool> sendOtp(String phone) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        ApiEndpoints.sendOtp,
        data: {'phone': phone},
      );
      final provider = res['provider'] as String?;
      final resendAfter = (res['resendAfterSeconds'] as num?)?.toInt() ?? 30;
      state = state.copyWith(
        isLoading: false,
        pendingChallengeId: res['challengeId'] as String,
        pendingPhone: res['phone'] as String,
        otpProvider: provider,
        clearOtpProvider: provider == null,
        resendAfterSeconds: resendAfter > 0 ? resendAfter : 30,
        sandboxOtpHint: res['sandboxOtp'] as String?,
        clearSandboxOtpHint: res['sandboxOtp'] == null,
      );
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> verifyOtp(String otp) async {
    if (state.pendingChallengeId == null || state.pendingPhone == null) {
      state = state.copyWith(error: 'Please request an OTP first');
      return false;
    }
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        ApiEndpoints.verifyOtp,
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
      final user = UserProfile.fromJson(res['user'] as Map<String, dynamic>);
      final isNew = res['isNewUser'] as bool? ?? !user.isProfileComplete;
      if (!isNew) {
        await socketService.connect();
        await pushService.initialize();
      }
      state = AuthState(
        status: isNew
            ? AuthStatus.needsRegistration
            : AuthStatus.authenticated,
        user: user,
      );
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> completeRegistration({
    required String fullName,
    String? email,
    String? photoUrl,
    required bool termsAccepted,
    String? referralCodeUsed,
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        ApiEndpoints.customerProfile,
        data: {
          'fullName': fullName,
          if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
          if (photoUrl != null) 'photoUrl': photoUrl,
          'termsAccepted': termsAccepted,
          if (referralCodeUsed != null && referralCodeUsed.trim().isNotEmpty)
            'referralCodeUsed': referralCodeUsed.trim(),
        },
      );
      final user = UserProfile.fromJson(res);
      await socketService.connect();
      await pushService.initialize();
      state = AuthState(status: AuthStatus.authenticated, user: user);
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> updateProfile({
    String? fullName,
    String? email,
    String? photoUrl,
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.patch(
        ApiEndpoints.customerProfile,
        data: {
          if (fullName != null) 'fullName': fullName,
          if (email != null) 'email': email,
          if (photoUrl != null) 'photoUrl': photoUrl,
        },
      );
      final user = UserProfile.fromJson(res);
      state = state.copyWith(isLoading: false, user: user);
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> logout() async {
    try {
      await apiClient.post(ApiEndpoints.logout);
    } catch (_) {}
    socketService.disconnect();
    await tokenStorage.clearTokens();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  void handleSessionExpired() {
    socketService.disconnect();
    state = const AuthState(
      status: AuthStatus.unauthenticated,
      error: 'Your session has expired. Please sign in again.',
    );
  }
}

final savedPlacesProvider =
    FutureProvider.autoDispose<List<SavedPlace>>((ref) async {
  final auth = ref.watch(authStateProvider);
  if (auth.status != AuthStatus.authenticated) return [];
  final res = await ref.read(apiClientProvider).get(ApiEndpoints.savedPlaces);
  final list = (res['places'] as List?) ?? [];
  return list
      .map((e) => SavedPlace.fromJson(e as Map<String, dynamic>))
      .toList();
});

class BookingFlowState {
  final GeoPoint? pickup;
  final GeoPoint? drop;
  final List<VehicleEstimate> estimates;
  final VehicleCategory? selectedCategory;
  final String? couponCode;
  final double? couponDiscount;
  final PaymentMethod paymentMethod;
  final TripModel? activeTrip;
  final bool isLoading;
  final String? error;

  const BookingFlowState({
    this.pickup,
    this.drop,
    this.estimates = const [],
    this.selectedCategory,
    this.couponCode,
    this.couponDiscount,
    this.paymentMethod = PaymentMethod.upi,
    this.activeTrip,
    this.isLoading = false,
    this.error,
  });

  VehicleEstimate? get selectedEstimate {
    if (selectedCategory == null || estimates.isEmpty) return null;
    try {
      return estimates
          .firstWhere((e) => e.vehicleCategory == selectedCategory);
    } catch (_) {
      return estimates.first;
    }
  }

  BookingFlowState copyWith({
    GeoPoint? pickup,
    GeoPoint? drop,
    List<VehicleEstimate>? estimates,
    VehicleCategory? selectedCategory,
    String? couponCode,
    bool clearCoupon = false,
    double? couponDiscount,
    PaymentMethod? paymentMethod,
    TripModel? activeTrip,
    bool clearTrip = false,
    bool? isLoading,
    String? error,
  }) {
    return BookingFlowState(
      pickup: pickup ?? this.pickup,
      drop: drop ?? this.drop,
      estimates: estimates ?? this.estimates,
      selectedCategory: selectedCategory ?? this.selectedCategory,
      couponCode: clearCoupon ? null : (couponCode ?? this.couponCode),
      couponDiscount:
          clearCoupon ? null : (couponDiscount ?? this.couponDiscount),
      paymentMethod: paymentMethod ?? this.paymentMethod,
      activeTrip: clearTrip ? null : (activeTrip ?? this.activeTrip),
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

final bookingFlowProvider =
    StateNotifierProvider<BookingFlowNotifier, BookingFlowState>((ref) {
  return BookingFlowNotifier(
    apiClient: ref.read(apiClientProvider),
    socketService: ref.read(socketServiceProvider),
  );
});

class BookingFlowNotifier extends StateNotifier<BookingFlowState> {
  final ApiClient apiClient;
  final SocketService socketService;
  final _uuid = const Uuid();
  String? _currentIdempotencyKey;

  BookingFlowNotifier({
    required this.apiClient,
    required this.socketService,
  }) : super(const BookingFlowState());

  void setPickup(GeoPoint pickup) {
    state = state.copyWith(pickup: pickup, error: null);
  }

  void setDrop(GeoPoint drop) {
    state = state.copyWith(drop: drop, error: null);
  }

  void selectVehicle(VehicleCategory category) {
    state = state.copyWith(selectedCategory: category, error: null);
  }

  void selectPaymentMethod(PaymentMethod method) {
    state = state.copyWith(paymentMethod: method, error: null);
  }

  Future<bool> fetchEstimates({String? couponCode}) async {
    if (state.pickup == null || state.drop == null) {
      state = state.copyWith(error: 'Please select both pickup and drop.');
      return false;
    }
    state = state.copyWith(isLoading: true, error: null);
    try {
      final code = couponCode ?? state.couponCode;
      final res = await apiClient.post(
        ApiEndpoints.tripEstimate,
        data: {
          'pickup': state.pickup!.toJson(),
          'drop': state.drop!.toJson(),
          if (code != null && code.isNotEmpty) 'couponCode': code,
        },
      );
      final list = (res['vehicles'] as List?) ?? [];
      final estimates = list
          .map((e) => VehicleEstimate.fromJson(e as Map<String, dynamic>))
          .toList();
      _currentIdempotencyKey = _uuid.v4();
      state = state.copyWith(
        isLoading: false,
        estimates: estimates,
        selectedCategory: state.selectedCategory ??
            (estimates.isNotEmpty ? estimates.first.vehicleCategory : null),
      );
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<bool> applyCoupon(String code) async {
    final est = state.selectedEstimate;
    if (est == null) return false;
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        ApiEndpoints.applyOffer,
        data: {
          'code': code.trim().toUpperCase(),
          'fareAmount': est.fareBreakdown.finalEstimatedFare +
              est.fareBreakdown.discountAmount,
          'vehicleCategory': est.vehicleCategory.apiValue,
        },
      );
      final appliedCode = res['code'] as String;
      final discount = (res['discountAmount'] as num).toDouble();
      state = state.copyWith(
        couponCode: appliedCode,
        couponDiscount: discount,
        isLoading: false,
      );
      await fetchEstimates(couponCode: appliedCode);
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  Future<void> clearCoupon() async {
    state = state.copyWith(clearCoupon: true);
    if (state.pickup != null && state.drop != null) {
      await fetchEstimates();
    }
  }

  Future<TripModel?> confirmAndCreateTrip() async {
    if (state.pickup == null ||
        state.drop == null ||
        state.selectedCategory == null) {
      state = state.copyWith(error: 'Incomplete booking details');
      return null;
    }
    state = state.copyWith(isLoading: true, error: null);
    try {
      _currentIdempotencyKey ??= _uuid.v4();
      final res = await apiClient.post(
        ApiEndpoints.trips,
        data: {
          'pickup': state.pickup!.toJson(),
          'drop': state.drop!.toJson(),
          'vehicleCategory': state.selectedCategory!.apiValue,
          'paymentMethod': state.paymentMethod.apiValue,
          if (state.couponCode != null) 'couponCode': state.couponCode,
          'idempotencyKey': _currentIdempotencyKey,
        },
      );
      final trip = TripModel.fromJson(res);
      socketService.subscribeToTrip(trip.id);
      state = state.copyWith(isLoading: false, activeTrip: trip);
      return trip;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return null;
    }
  }

  Future<TripModel?> refreshTrip(String tripId) async {
    try {
      final res = await apiClient.get(ApiEndpoints.tripById(tripId));
      final trip = TripModel.fromJson(res);
      state = state.copyWith(activeTrip: trip);
      return trip;
    } catch (_) {
      return state.activeTrip;
    }
  }

  void updateTripFromSocket(Map<String, dynamic> data) {
    try {
      final trip = TripModel.fromJson(data);
      state = state.copyWith(activeTrip: trip);
    } catch (_) {}
  }

  Future<bool> cancelActiveTrip({String? reason}) async {
    final trip = state.activeTrip;
    if (trip == null) return false;
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await apiClient.post(
        ApiEndpoints.cancelTrip(trip.id),
        data: {if (reason != null) 'reason': reason},
      );
      final updated = TripModel.fromJson(res);
      socketService.unsubscribeFromTrip(trip.id);
      state = state.copyWith(isLoading: false, activeTrip: updated);
      return true;
    } on AppException catch (e) {
      state = state.copyWith(isLoading: false, error: e.message);
      return false;
    }
  }

  void resetFlow() {
    _currentIdempotencyKey = null;
    state = const BookingFlowState();
  }
}
