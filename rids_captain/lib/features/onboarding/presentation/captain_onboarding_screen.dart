import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class CaptainOnboardingScreen extends ConsumerStatefulWidget {
  const CaptainOnboardingScreen({super.key});

  @override
  ConsumerState<CaptainOnboardingScreen> createState() =>
      _CaptainOnboardingScreenState();
}

class _CaptainOnboardingScreenState
    extends ConsumerState<CaptainOnboardingScreen> {
  final _pageController = PageController();
  int _page = 0;

  static const _slides = [
    (
      icon: Icons.currency_rupee_rounded,
      accent: CaptainColors.gold,
      badge: 'KEEP MORE OF EVERY FARE',
      title: 'Drive Smarter. Earn More.',
      body:
          'Choose Bike, Auto, or Cab rides. Upgrade to Daily Pro (₹19/day) or Monthly Pro (₹570) for 0% platform commission.',
    ),
    (
      icon: Icons.bolt_rounded,
      accent: CaptainColors.neonGreen,
      badge: 'OPT-IN SMART AUTO-ACCEPT',
      title: 'Your Rules. Your Routes.',
      body:
          'Set minimum fare, distance, and preferred zones. Enable Smart Auto-Accept for RIDS rides only when you want it.',
    ),
    (
      icon: Icons.verified_user_rounded,
      accent: CaptainColors.gold,
      badge: '24×7 CAPTAIN SAFETY',
      title: 'Protected On Every Trip',
      body:
          'Verified passenger trips, OTP ride start, instant Safety Desk SOS, and transparent digital wallet settlements.',
    ),
  ];

  Future<void> _goLogin() async {
    await ref.read(captainTokenStorageProvider).setOnboardingSeen();
    if (mounted) context.go('/login');
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isLast = _page == _slides.length - 1;
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const CaptainWordmark(fontSize: 17),
                  TextButton(
                    onPressed: _goLogin,
                    child: const Text(
                      'Skip',
                      style: TextStyle(color: CaptainColors.silver),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView.builder(
                controller: _pageController,
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _page = i),
                itemBuilder: (context, index) {
                  final s = _slides[index];
                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 28),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 184,
                          height: 184,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: RadialGradient(
                              colors: [
                                s.accent.withValues(alpha: 0.24),
                                CaptainColors.charcoal,
                                CaptainColors.pureBlack,
                              ],
                            ),
                            border: Border.all(
                              color: s.accent.withValues(alpha: 0.6),
                              width: 1.5,
                            ),
                          ),
                          child: Icon(s.icon, size: 78, color: s.accent),
                        ),
                        const SizedBox(height: 30),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          decoration: CaptainTheme.cardDecoration(radius: 20),
                          child: Text(
                            s.badge,
                            style: TextStyle(
                              color: s.accent,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.2,
                            ),
                          ),
                        ),
                        const SizedBox(height: 18),
                        Text(
                          s.title,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: CaptainColors.white,
                            fontSize: 26,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          s.body,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: CaptainColors.silver,
                            fontSize: 14,
                            height: 1.5,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(
                      _slides.length,
                      (i) => AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        width: _page == i ? 24 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: _page == i
                              ? CaptainColors.gold
                              : CaptainColors.border,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  CaptainPrimaryButton(
                    label: isLast ? 'Login / Register as Captain' : 'Next',
                    color: isLast ? CaptainColors.gold : CaptainColors.neonGreen,
                    onPressed: () {
                      if (isLast) {
                        _goLogin();
                      } else {
                        _pageController.nextPage(
                          duration: const Duration(milliseconds: 300),
                          curve: Curves.easeOut,
                        );
                      }
                    },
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
