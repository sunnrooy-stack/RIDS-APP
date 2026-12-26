import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:rids_captain/core/config/api_endpoints.dart';
import 'package:rids_captain/core/config/formatters.dart';
import 'package:rids_captain/core/network/api_client.dart';
import 'package:rids_captain/core/network/socket_service.dart';
import 'package:rids_captain/core/security/token_storage.dart';
import 'package:rids_captain/core/theme/captain_theme.dart';
import 'package:rids_captain/features/authentication/presentation/captain_login_screen.dart';
import 'package:rids_captain/features/onboarding/presentation/captain_onboarding_screen.dart';
import 'package:rids_captain/shared/models/captain_models.dart';
import 'package:rids_captain/shared/services/captain_providers.dart';
import 'package:rids_captain/shared/services/push_service.dart';

class MockApiClient extends Mock implements CaptainApiClient {}

class MockTokenStorage extends Mock implements CaptainTokenStorage {}

class MockSocketService extends Mock implements CaptainSocketService {}

class MockPushService extends Mock implements CaptainPushService {}

void main() {
  late MockApiClient apiClient;
  late MockTokenStorage tokenStorage;
  late MockSocketService socketService;
  late MockPushService pushService;

  setUp(() {
    apiClient = MockApiClient();
    tokenStorage = MockTokenStorage();
    socketService = MockSocketService();
    pushService = MockPushService();

    when(() => tokenStorage.saveTokens(
          accessToken: any(named: 'accessToken'),
          refreshToken: any(named: 'refreshToken'),
        )).thenAnswer((_) async {});
    when(() => tokenStorage.clearTokens()).thenAnswer((_) async {});
    when(() => tokenStorage.getLanguageCode()).thenAnswer((_) async => 'en');
    when(() => socketService.connect()).thenAnswer((_) async {});
    when(() => socketService.disconnect()).thenReturn(null);
    when(() => socketService.subscribeToTrip(any())).thenReturn(null);
    when(() => pushService.initialize()).thenAnswer((_) async {});
  });

  group('Captain Models & Formatters', () {
    test('formats INR & parses RideRequestModel & AutoAcceptPreferences', () {
      expect(CaptainFormatters.inr(570), contains('570'));
      expect(CaptainFormatters.inr(570), contains('₹'));

      final req = RideRequestModel.fromJson({
        'id': 'trip-101',
        'bookingCode': 'RIDS-889900',
        'status': 'SEARCHING_FOR_DRIVER',
        'assignmentType': 'AUTO_ACCEPT',
        'vehicleCategory': 'AUTO',
        'customerName': 'Ananya Rao',
        'customerRating': 4.95,
        'pickup': {'address': 'Indiranagar', 'lat': 12.97, 'lng': 77.64},
        'drop': {'address': 'MG Road', 'lat': 12.98, 'lng': 77.61},
        'pickupDistanceKm': 1.2,
        'distanceKm': 5.4,
        'durationMin': 16,
        'estimatedFare': 124.0,
        'paymentMethod': 'UPI',
        'paymentStatus': 'PENDING',
        'startOtp': '5521',
        'createdAt': '2026-12-20T00:00:00.000Z',
      });
      expect(req.vehicleCategory, VehicleCategory.auto);
      expect(req.assignmentType, 'AUTO_ACCEPT');
      expect(req.estimatedFare, 124.0);

      final prefs = AutoAcceptPreferences.fromJson({});
      expect(prefs.enabled, isFalse); // OFF by default
    });
  });

  group('Captain Auth & Dispatch Workflows', () {
    test('OTP login, unverified go-online rejection, and simultaneous accept guard',
        () async {
      final lang = CaptainLanguageNotifier(
        tokenStorage: tokenStorage,
        apiClient: apiClient,
      );
      final auth = CaptainAuthNotifier(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
        socketService: socketService,
        pushService: pushService,
        languageNotifier: lang,
      );

      when(() => apiClient.post(
            CaptainEndpoints.sendOtp,
            data: {'phone': '+919900001111'},
          )).thenAnswer((_) async => {
            'challengeId': 'drv-ch-1',
            'phone': '+919900001111',
          });

      expect(await auth.sendOtp('+919900001111'), isTrue);

      when(() => apiClient.post(
            CaptainEndpoints.verifyOtp,
            data: {
              'phone': '+919900001111',
              'otp': '654321',
              'challengeId': 'drv-ch-1',
            },
          )).thenAnswer((_) async => {
            'accessToken': 'drv-access',
            'refreshToken': 'drv-refresh',
          });

      when(() => apiClient.get(CaptainEndpoints.profile)).thenAnswer(
        (_) async => {
          'id': 'drv-1',
          'fullName': 'Ramesh Gowda',
          'phone': '+919900001111',
          'vehicleCategory': 'AUTO',
          'verificationStatus': 'PENDING',
          'isProfileComplete': true,
        },
      );

      expect(await auth.verifyOtp('654321'), isTrue);
      expect(auth.state.status, CaptainAuthStatus.authenticated);

      // Unverified driver rejected by backend when attempting to go online
      when(() => apiClient.post(
            CaptainEndpoints.availability,
            data: any(named: 'data'),
          )).thenThrow(const CaptainException(
        message: 'Cannot go online: verification status is PENDING',
        statusCode: 403,
      ));

      expect(await auth.toggleOnline(true), isFalse);
      expect(auth.state.error, contains('PENDING'));

      // Dispatch reject & duplicate accept handling
      final dispatch = CaptainDispatchNotifier(
        apiClient: apiClient,
        socketService: socketService,
      );
      when(() => apiClient.post(CaptainEndpoints.acceptRequest('trip-99')))
          .thenThrow(const CaptainException(
        message: 'This ride request was already assigned to another driver',
        statusCode: 409,
      ));
      when(() => apiClient.get(CaptainEndpoints.requests)).thenAnswer(
        (_) async => {'newRequests': [], 'completedRides': [], 'cancelledRides': []},
      );

      expect(await dispatch.acceptRide('trip-99'), isFalse);
      expect(dispatch.state.error, contains('already assigned'));
    });
  });

  group('Captain Widget Smoke Tests', () {
    testWidgets('Onboarding renders all 3 Captain slides', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            captainTokenStorageProvider.overrideWithValue(tokenStorage),
            captainApiClientProvider.overrideWithValue(apiClient),
          ],
          child: MaterialApp(
            theme: CaptainTheme.darkTheme(),
            home: const CaptainOnboardingScreen(),
          ),
        ),
      );
      expect(find.text('Drive Smarter. Earn More.'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(find.text('Your Rules. Your Routes.'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(find.text('Protected On Every Trip'), findsOneWidget);
      expect(find.text('Login / Register as Captain'), findsOneWidget);
    });

    testWidgets('CaptainLoginScreen validates Indian 10-digit mobile number',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            captainTokenStorageProvider.overrideWithValue(tokenStorage),
            captainApiClientProvider.overrideWithValue(apiClient),
            captainSocketProvider.overrideWithValue(socketService),
            captainPushProvider.overrideWithValue(pushService),
          ],
          child: MaterialApp(
            theme: CaptainTheme.darkTheme(),
            home: const CaptainLoginScreen(),
          ),
        ),
      );

      expect(find.text('Captain Sign In'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField), '1234');
      await tester.tap(find.text('Send OTP'));
      await tester.pump();
      expect(
        find.text('Enter a valid 10-digit Indian mobile number'),
        findsOneWidget,
      );
    });

    testWidgets(
        'CaptainLoginScreen shows WhatsApp OTP notice for openwa provider',
        (tester) async {
      when(() => apiClient.post(
            CaptainEndpoints.sendOtp,
            data: {'phone': '+919900001111'},
          )).thenAnswer((_) async => {
            'challengeId': 'drv-wa-1',
            'phone': '+919900001111',
            'provider': 'openwa',
            'resendAfterSeconds': 60,
          });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            captainTokenStorageProvider.overrideWithValue(tokenStorage),
            captainApiClientProvider.overrideWithValue(apiClient),
            captainSocketProvider.overrideWithValue(socketService),
            captainPushProvider.overrideWithValue(pushService),
          ],
          child: MaterialApp(
            theme: CaptainTheme.darkTheme(),
            home: const CaptainLoginScreen(),
          ),
        ),
      );

      await tester.enterText(find.byType(TextFormField), '9900001111');
      await tester.tap(find.text('Send OTP'));
      await tester.pump();
      await tester.pump();

      expect(
        find.text(
          'Enter the 6-digit OTP sent on WhatsApp to +91 9900001111',
        ),
        findsOneWidget,
      );
      expect(
        find.text(
          'OTP sent via WhatsApp. Please check your WhatsApp messages.',
        ),
        findsOneWidget,
      );
      expect(find.text('Resend in 60s'), findsOneWidget);
    });
  });
}
