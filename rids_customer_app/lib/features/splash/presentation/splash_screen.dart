import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _scaleAnim;
  late final Animation<double> _fadeAnim;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..forward();

    _scaleAnim = CurvedAnimation(parent: _controller, curve: Curves.easeOutBack);
    _fadeAnim = CurvedAnimation(parent: _controller, curve: Curves.easeIn);

    _bootstrap();
  }

  Future<void> _bootstrap() async {
    await Future.wait<void>([
      ref.read(authStateProvider.notifier).checkSession(),
      Future<void>.delayed(const Duration(milliseconds: 1700)),
    ]);

    if (!mounted) return;
    final seenOnboarding =
        await ref.read(tokenStorageProvider).hasSeenOnboarding();
    if (!mounted) return;

    final authStatus = ref.read(authStateProvider).status;
    switch (authStatus) {
      case AuthStatus.authenticated:
        context.go('/home');
      case AuthStatus.needsRegistration:
        context.go('/register');
      case AuthStatus.unauthenticated:
      case AuthStatus.unknown:
        context.go(seenOnboarding ? '/login' : '/onboarding');
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(languageProvider);
    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: SafeArea(
        child: Stack(
          children: [
            Center(
              child: FadeTransition(
                opacity: _fadeAnim,
                child: ScaleTransition(
                  scale: _scaleAnim,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const RidsLogo(size: 108, showGlow: true),
                      const SizedBox(height: 28),
                      const Text(
                        'RIDS',
                        style: TextStyle(
                          color: RidsColors.white,
                          fontSize: 38,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 8,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Text(
                          RidsStrings.t(lang, 'tagline'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: RidsColors.neonGreen,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 2.2,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            Positioned(
              bottom: 48,
              left: 0,
              right: 0,
              child: Column(
                children: [
                  const SizedBox(
                    width: 28,
                    height: 28,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.4,
                      color: RidsColors.neonGreen,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    RidsStrings.t(lang, 'brandMotto'),
                    style: const TextStyle(
                      color: RidsColors.silverMuted,
                      fontSize: 11,
                      letterSpacing: 1.5,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
