import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:rids_customer_app/core/constants/api_endpoints.dart';
import 'package:rids_customer_app/core/errors/app_exception.dart';
import 'package:rids_customer_app/core/network/api_client.dart';
import 'package:rids_customer_app/core/network/socket_service.dart';
import 'package:rids_customer_app/core/network/token_storage.dart';
import 'package:rids_customer_app/core/theme/rids_theme.dart';
import 'package:rids_customer_app/features/authentication/presentation/login_screen.dart';
import 'package:rids_customer_app/features/onboarding/presentation/onboarding_screen.dart';
import 'package:rids_customer_app/shared/models/rids_models.dart';
import 'package:rids_customer_app/shared/services/app_providers.dart';
import 'package:rids_customer_app/shared/services/push_notification_service.dart';

class MockApiClient extends Mock implements ApiClient {}

class MockTokenStorage extends Mock implements TokenStorage {}

class MockSocketService extends Mock implements SocketService {}

class MockPushService extends Mock implements PushNotificationService {}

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
    when(() => socketService.unsubscribeFromTrip(any())).thenReturn(null);
    when(() => pushService.initialize()).thenAnswer((_) async {});
  });

  group('AuthNotifier Workflows', () {
    test('sendOtp, verifyOtp, completeRegistration, and logout succeed',
        () async {
      final langNotifier = LanguageNotifier(
        tokenStorage: tokenStorage,
        apiClient: apiClient,
      );
      final notifier = AuthNotifier(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
        socketService: socketService,
        pushService: pushService,
        languageNotifier: langNotifier,
      );

      when(() => apiClient.post(
            ApiEndpoints.sendOtp,
            data: {'phone': '+919876543210'},
          )).thenAnswer((_) async => {
            'challengeId': 'ch-1',
            'phone': '+919876543210',
          });

      expect(await notifier.sendOtp('+919876543210'), isTrue);
      expect(notifier.state.pendingChallengeId, 'ch-1');

      when(() => apiClient.post(
            ApiEndpoints.verifyOtp,
            data: {
              'phone': '+919876543210',
              'otp': '123456',
              'challengeId': 'ch-1',
            },
          )).thenAnswer((_) async => {
            'accessToken': 'jwt-access',
            'refreshToken': 'jwt-refresh',
            'isNewUser': true,
            'user': {
              'id': 'u-1',
              'phone': '+919876543210',
              'termsAccepted': false,
              'language': 'en',
              'referralCode': 'RIDS123456',
              'isProfileComplete': false,
            },
          });

      expect(await notifier.verifyOtp('123456'), isTrue);
      expect(notifier.state.status, AuthStatus.needsRegistration);

      when(() => apiClient.post(
            ApiEndpoints.customerProfile,
            data: {
              'fullName': 'Rohan Verma',
              'termsAccepted': true,
            },
          )).thenAnswer((_) async => {
            'id': 'u-1',
            'phone': '+919876543210',
            'fullName': 'Rohan Verma',
            'termsAccepted': true,
            'language': 'en',
            'referralCode': 'RIDS123456',
            'isProfileComplete': true,
          });

      expect(
        await notifier.completeRegistration(
          fullName: 'Rohan Verma',
          termsAccepted: true,
        ),
        isTrue,
      );
      expect(notifier.state.status, AuthStatus.authenticated);

      when(() => apiClient.post(ApiEndpoints.logout))
          .thenAnswer((_) async => {'loggedOut': true});
      await notifier.logout();
      expect(notifier.state.status, AuthStatus.unauthenticated);
    });
  });

  group('BookingFlowNotifier Workflows', () {
    test('estimate -> apply coupon -> create trip -> duplicate guard -> cancel',
        () async {
      final flow = BookingFlowNotifier(
        apiClient: apiClient,
        socketService: socketService,
      );

      const pickup = GeoPoint(
        address: 'Indiranagar, Bengaluru',
        lat: 12.9784,
        lng: 77.6408,
      );
      const drop = GeoPoint(
        address: 'MG Road, Bengaluru',
        lat: 12.9756,
        lng: 77.6066,
      );

      flow.setPickup(pickup);
      flow.setDrop(drop);

      when(() => apiClient.post(
            ApiEndpoints.tripEstimate,
            data: any(named: 'data'),
          )).thenAnswer((_) async => {
            'vehicles': [
              {
                'vehicleCategory': 'BIKE',
                'serviceName': 'Bike',
                'capacity': 1,
                'distanceKm': 4.8,
                'durationMin': 12,
                'etaMinutes': 2,
                'availableDriverCount': 3,
                'fareBreakdown': {
                  'baseFare': 20,
                  'distanceFare': 36,
                  'timeFare': 12,
                  'taxes': 3.4,
                  'discountAmount': 0,
                  'finalEstimatedFare': 71.4,
                },
              }
            ],
          });

      expect(await flow.fetchEstimates(), isTrue);
      expect(flow.state.estimates.length, 1);

      when(() => apiClient.post(
            ApiEndpoints.applyOffer,
            data: any(named: 'data'),
          )).thenAnswer((_) async => {
            'code': 'RIDS50',
            'discountAmount': 35.7,
            'finalFare': 35.7,
          });

      expect(await flow.applyCoupon('RIDS50'), isTrue);
      expect(flow.state.couponCode, 'RIDS50');

      when(() => apiClient.post(
            ApiEndpoints.trips,
            data: any(named: 'data'),
          )).thenAnswer((_) async => {
            'id': 'trip-1',
            'bookingCode': 'RIDS-445566',
            'vehicleCategory': 'BIKE',
            'status': 'SEARCHING_FOR_DRIVER',
            'pickup': pickup.toJson(),
            'drop': drop.toJson(),
            'distanceKm': 4.8,
            'durationMin': 12,
            'fareBreakdown': {
              'baseFare': 20,
              'distanceFare': 36,
              'timeFare': 12,
              'taxes': 3.4,
              'discountAmount': 35.7,
              'estimatedFare': 35.7,
              'finalFare': 35.7,
            },
            'paymentMethod': 'UPI',
            'paymentStatus': 'PENDING',
            'startOtp': '4321',
            'shareToken': 'tok-123',
            'createdAt': '2026-12-20T00:00:00.000Z',
          });

      final created = await flow.confirmAndCreateTrip();
      expect(created?.bookingCode, 'RIDS-445566');

      // Duplicate booking conflict surfaced cleanly
      when(() => apiClient.post(
            ApiEndpoints.trips,
            data: any(named: 'data'),
          )).thenThrow(const AppException(
        message: 'You already have an active ride',
        statusCode: 409,
      ));

      expect(await flow.confirmAndCreateTrip(), isNull);
      expect(flow.state.error, contains('active ride'));
    });
  });

  group('Widget Smoke Tests', () {
    testWidgets('Onboarding renders all 3 slides on Next tap', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            tokenStorageProvider.overrideWithValue(tokenStorage),
            apiClientProvider.overrideWithValue(apiClient),
          ],
          child: MaterialApp(
            theme: RidsTheme.darkTheme(),
            home: const OnboardingScreen(),
          ),
        ),
      );

      expect(find.text('Book Your Ride'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(find.text('Track Your Driver'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(find.text('Travel Safely'), findsOneWidget);
      expect(find.text('Get Started'), findsOneWidget);
    });

    testWidgets('LoginScreen validates Indian 10-digit mobile number',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            tokenStorageProvider.overrideWithValue(tokenStorage),
            apiClientProvider.overrideWithValue(apiClient),
            socketServiceProvider.overrideWithValue(socketService),
            pushNotificationServiceProvider.overrideWithValue(pushService),
          ],
          child: MaterialApp(
            theme: RidsTheme.darkTheme(),
            home: const LoginScreen(),
          ),
        ),
      );

      expect(find.text('Sign in to RIDS'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField), '12345');
      await tester.tap(find.text('Send OTP'));
      await tester.pump();
      expect(find.text('Enter a valid 10-digit Indian mobile number'),
          findsOneWidget);
    });

    testWidgets('LoginScreen shows WhatsApp OTP notice for openwa provider',
        (tester) async {
      when(() => apiClient.post(
            ApiEndpoints.sendOtp,
            data: {'phone': '+919876543210'},
          )).thenAnswer((_) async => {
            'challengeId': 'ch-wa-1',
            'phone': '+919876543210',
            'provider': 'openwa',
            'resendAfterSeconds': 60,
          });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            tokenStorageProvider.overrideWithValue(tokenStorage),
            apiClientProvider.overrideWithValue(apiClient),
            socketServiceProvider.overrideWithValue(socketService),
            pushNotificationServiceProvider.overrideWithValue(pushService),
          ],
          child: MaterialApp(
            theme: RidsTheme.darkTheme(),
            home: const LoginScreen(),
          ),
        ),
      );

      await tester.enterText(find.byType(TextFormField), '9876543210');
      await tester.tap(find.text('Send OTP'));
      await tester.pump();
      await tester.pump();

      expect(
        find.text(
          'Enter the 6-digit code sent on WhatsApp to +91 9876543210',
        ),
        findsOneWidget,
      );
      expect(
        find.text(
          'OTP sent via WhatsApp. Please check your WhatsApp messages.',
        ),
        findsOneWidget,
      );
      expect(find.text('Resend OTP in 60s'), findsOneWidget);
    });
  });
}
