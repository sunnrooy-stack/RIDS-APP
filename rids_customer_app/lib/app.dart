import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'core/theme/rids_theme.dart';
import 'features/authentication/presentation/login_screen.dart';
import 'features/authentication/presentation/register_screen.dart';
import 'features/booking/presentation/booking_confirmation_screen.dart';
import 'features/driver_tracking/presentation/finding_driver_screen.dart';
import 'features/driver_tracking/presentation/live_tracking_screen.dart';
import 'features/home/presentation/home_shell.dart';
import 'features/locations/presentation/location_selection_screen.dart';
import 'features/notifications/presentation/notifications_screen.dart';
import 'features/payments/presentation/payment_methods_screen.dart';
import 'features/privacy/presentation/privacy_center_screen.dart';
import 'features/ratings/presentation/rating_screen.dart';
import 'features/safety/presentation/safety_screen.dart';
import 'features/splash/presentation/splash_screen.dart';
import 'features/onboarding/presentation/onboarding_screen.dart';
import 'features/support/presentation/support_screen.dart';
import 'features/vehicles/presentation/vehicle_selection_screen.dart';
import 'shared/services/app_providers.dart';
import 'shared/widgets/location_permission_gate.dart';

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/splash',
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, __) => const SplashScreen(),
      ),
      GoRoute(
        path: '/onboarding',
        builder: (_, __) => const OnboardingScreen(),
      ),
      GoRoute(
        path: '/login',
        builder: (_, __) => const LoginScreen(),
      ),
      GoRoute(
        path: '/register',
        builder: (_, __) => const RegisterScreen(),
      ),
      GoRoute(
        path: '/home',
        builder: (_, __) => const HomeShell(),
      ),
      GoRoute(
        path: '/locations',
        builder: (_, state) => LocationSelectionScreen(
          saveType: state.uri.queryParameters['saveType'],
        ),
      ),
      GoRoute(
        path: '/vehicles',
        builder: (_, __) => const VehicleSelectionScreen(),
      ),
      GoRoute(
        path: '/booking-confirm',
        builder: (_, __) => const BookingConfirmationScreen(),
      ),
      GoRoute(
        path: '/payments',
        builder: (_, state) => PaymentMethodsScreen(
          tripId: state.uri.queryParameters['tripId'],
        ),
      ),
      GoRoute(
        path: '/finding-driver/:tripId',
        builder: (_, state) => FindingDriverScreen(
          tripId: state.pathParameters['tripId']!,
        ),
      ),
      GoRoute(
        path: '/tracking/:tripId',
        builder: (_, state) => LiveTrackingScreen(
          tripId: state.pathParameters['tripId']!,
        ),
      ),
      GoRoute(
        path: '/rate/:tripId',
        builder: (_, state) => RatingScreen(
          tripId: state.pathParameters['tripId']!,
        ),
      ),
      GoRoute(
        path: '/safety',
        builder: (_, state) => SafetyScreen(
          tripId: state.uri.queryParameters['tripId'],
        ),
      ),
      GoRoute(
        path: '/notifications',
        builder: (_, __) => const NotificationsScreen(),
      ),
      GoRoute(
        path: '/support',
        builder: (_, state) => SupportScreen(
          tripId: state.uri.queryParameters['tripId'],
          initialCategory: state.uri.queryParameters['category'],
        ),
      ),
      GoRoute(
        path: '/privacy',
        builder: (_, __) => const PrivacyCenterScreen(),
      ),
    ],
  );
});

class RidsCustomerApp extends ConsumerWidget {
  const RidsCustomerApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    final langCode = ref.watch(languageProvider);

    return MaterialApp.router(
      title: 'RIDS',
      debugShowCheckedModeBanner: false,
      theme: RidsTheme.darkTheme(),
      locale: Locale(langCode),
      supportedLocales: const [Locale('en'), Locale('hi')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: router,
      builder: (context, child) => LocationPermissionGate(
        child: child ?? const SizedBox.shrink(),
      ),
    );
  }
}
