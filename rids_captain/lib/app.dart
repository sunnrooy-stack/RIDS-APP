import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'core/theme/captain_theme.dart';
import 'features/active_ride/presentation/active_ride_screen.dart';
import 'features/authentication/presentation/captain_login_screen.dart';
import 'features/auto_accept/presentation/auto_accept_screen.dart';
import 'features/dashboard/presentation/captain_shell.dart';
import 'features/notifications/presentation/captain_notifications_screen.dart';
import 'features/onboarding/presentation/captain_onboarding_screen.dart';
import 'features/privacy/presentation/captain_privacy_screen.dart';
import 'features/registration/presentation/driver_registration_screen.dart';
import 'features/ride_requests/presentation/incoming_request_screen.dart';
import 'features/safety/presentation/captain_safety_screen.dart';
import 'features/splash/presentation/captain_splash_screen.dart';
import 'features/support/presentation/captain_support_screen.dart';
import 'features/verification/presentation/verification_status_screen.dart';
import 'features/wallet/presentation/wallet_screen.dart';
import 'shared/services/captain_providers.dart';
import 'shared/widgets/captain_location_permission_gate.dart';

final captainRouterProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/splash',
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const CaptainSplashScreen()),
      GoRoute(
        path: '/onboarding',
        builder: (_, __) => const CaptainOnboardingScreen(),
      ),
      GoRoute(path: '/login', builder: (_, __) => const CaptainLoginScreen()),
      GoRoute(
        path: '/register',
        builder: (_, __) => const DriverRegistrationScreen(),
      ),
      GoRoute(
        path: '/verification',
        builder: (_, __) => const VerificationStatusScreen(),
      ),
      GoRoute(path: '/home', builder: (_, __) => const CaptainShell()),
      GoRoute(
        path: '/incoming-request/:tripId',
        builder: (_, state) => IncomingRequestScreen(
          tripId: state.pathParameters['tripId']!,
        ),
      ),
      GoRoute(
        path: '/active-ride',
        builder: (_, __) => const ActiveRideScreen(),
      ),
      GoRoute(
        path: '/auto-accept',
        builder: (_, __) => const AutoAcceptScreen(),
      ),
      GoRoute(path: '/wallet', builder: (_, __) => const WalletScreen()),
      GoRoute(
        path: '/safety',
        builder: (_, state) =>
            CaptainSafetyScreen(tripId: state.uri.queryParameters['tripId']),
      ),
      GoRoute(
        path: '/support',
        builder: (_, state) => CaptainSupportScreen(
          initialCategory: state.uri.queryParameters['category'],
        ),
      ),
      GoRoute(
        path: '/notifications',
        builder: (_, __) => const CaptainNotificationsScreen(),
      ),
      GoRoute(
        path: '/privacy',
        builder: (_, __) => const CaptainPrivacyScreen(),
      ),
    ],
  );
});

class RidsCaptainApp extends ConsumerWidget {
  const RidsCaptainApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(captainRouterProvider);
    final lang = ref.watch(captainLanguageProvider);

    return MaterialApp.router(
      title: 'RIDS CAPTAIN',
      debugShowCheckedModeBanner: false,
      theme: CaptainTheme.darkTheme(),
      locale: Locale(lang),
      supportedLocales: const [Locale('en'), Locale('hi')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: router,
      builder: (context, child) => CaptainLocationPermissionGate(
        child: child ?? const SizedBox.shrink(),
      ),
    );
  }
}
