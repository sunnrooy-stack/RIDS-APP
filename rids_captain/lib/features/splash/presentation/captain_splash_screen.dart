import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class CaptainSplashScreen extends ConsumerStatefulWidget {
  const CaptainSplashScreen({super.key});

  @override
  ConsumerState<CaptainSplashScreen> createState() =>
      _CaptainSplashScreenState();
}

class _CaptainSplashScreenState extends ConsumerState<CaptainSplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _scale;
  late final Animation<double> _fade;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1300),
    )..forward();
    _scale = CurvedAnimation(parent: _controller, curve: Curves.easeOutBack);
    _fade = CurvedAnimation(parent: _controller, curve: Curves.easeIn);
    _boot();
  }

  Future<void> _boot() async {
    await Future.wait<void>([
      ref.read(captainAuthProvider.notifier).checkSession(),
      Future<void>.delayed(const Duration(milliseconds: 1600)),
    ]);
    if (!mounted) return;
    final seen =
        await ref.read(captainTokenStorageProvider).hasSeenOnboarding();
    if (!mounted) return;
    final status = ref.read(captainAuthProvider).status;
    switch (status) {
      case CaptainAuthStatus.authenticated:
        context.go('/home');
      case CaptainAuthStatus.needsOnboarding:
        context.go('/register');
      case CaptainAuthStatus.unauthenticated:
      case CaptainAuthStatus.unknown:
        context.go(seen ? '/login' : '/onboarding');
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: SafeArea(
        child: Stack(
          children: [
            Center(
              child: FadeTransition(
                opacity: _fade,
                child: ScaleTransition(
                  scale: _scale,
                  child: const Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CaptainLogo(size: 108, showGlow: true),
                      SizedBox(height: 26),
                      Text(
                        'RIDS CAPTAIN',
                        style: TextStyle(
                          color: CaptainColors.white,
                          fontSize: 30,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 5,
                        ),
                      ),
                      SizedBox(height: 10),
                      Text(
                        'DRIVE SMARTER. EARN MORE.',
                        style: TextStyle(
                          color: CaptainColors.gold,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 2.2,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const Positioned(
              bottom: 46,
              left: 0,
              right: 0,
              child: Column(
                children: [
                  SizedBox(
                    width: 26,
                    height: 26,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.4,
                      color: CaptainColors.neonGreen,
                    ),
                  ),
                  SizedBox(height: 14),
                  Text(
                    'ONE PLATFORM. MILLIONS OF POSSIBILITIES.',
                    style: TextStyle(
                      color: CaptainColors.silverMuted,
                      fontSize: 10,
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
