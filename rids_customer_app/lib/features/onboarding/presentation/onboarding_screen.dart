import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final PageController _pageController = PageController();
  int _currentIndex = 0;

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _finishOnboarding() async {
    await ref.read(tokenStorageProvider).setOnboardingSeen();
    if (mounted) {
      context.go('/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(languageProvider);
    final slides = [
      _SlideData(
        icon: Icons.directions_car_filled_rounded,
        accent: RidsColors.neonGreen,
        title: RidsStrings.t(lang, 'onboard1Title'),
        subtitle: RidsStrings.t(lang, 'onboard1Body'),
        badge: 'BIKE • AUTO • CAB',
      ),
      _SlideData(
        icon: Icons.my_location_rounded,
        accent: RidsColors.white,
        title: RidsStrings.t(lang, 'onboard2Title'),
        subtitle: RidsStrings.t(lang, 'onboard2Body'),
        badge: 'REAL-TIME GPS TRACKING',
      ),
      _SlideData(
        icon: Icons.verified_user_rounded,
        accent: RidsColors.neonGreen,
        title: RidsStrings.t(lang, 'onboard3Title'),
        subtitle: RidsStrings.t(lang, 'onboard3Body'),
        badge: '24×7 SAFETY WORKFLOWS',
      ),
    ];

    final isLast = _currentIndex == slides.length - 1;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const RidsWordmark(fontSize: 18),
                  TextButton(
                    onPressed: _finishOnboarding,
                    child: Text(
                      RidsStrings.t(lang, 'skip'),
                      style: const TextStyle(
                        color: RidsColors.silver,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView.builder(
                controller: _pageController,
                itemCount: slides.length,
                onPageChanged: (index) => setState(() => _currentIndex = index),
                itemBuilder: (context, index) {
                  final slide = slides[index];
                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 28),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 196,
                          height: 196,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: RadialGradient(
                              colors: [
                                slide.accent.withValues(alpha: 0.22),
                                RidsColors.charcoal,
                                RidsColors.pureBlack,
                              ],
                            ),
                            border: Border.all(
                              color: slide.accent.withValues(alpha: 0.55),
                              width: 1.5,
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: slide.accent.withValues(alpha: 0.18),
                                blurRadius: 36,
                                spreadRadius: 4,
                              ),
                            ],
                          ),
                          child: Icon(
                            slide.icon,
                            size: 84,
                            color: slide.accent,
                          ),
                        ),
                        const SizedBox(height: 36),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: RidsColors.charcoal,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: RidsColors.borderSilver),
                          ),
                          child: Text(
                            slide.badge,
                            style: const TextStyle(
                              color: RidsColors.neonGreen,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.4,
                            ),
                          ),
                        ),
                        const SizedBox(height: 20),
                        Text(
                          slide.title,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontSize: 28,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          slide.subtitle,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: RidsColors.silver,
                            fontSize: 15,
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
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 28),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(
                      slides.length,
                      (index) => AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        width: _currentIndex == index ? 26 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: _currentIndex == index
                              ? RidsColors.neonGreen
                              : RidsColors.borderSilver,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  RidsPrimaryButton(
                    label: isLast
                        ? RidsStrings.t(lang, 'getStarted')
                        : RidsStrings.t(lang, 'next'),
                    icon: isLast
                        ? Icons.arrow_forward_rounded
                        : Icons.navigate_next_rounded,
                    onPressed: () {
                      if (isLast) {
                        _finishOnboarding();
                      } else {
                        _pageController.nextPage(
                          duration: const Duration(milliseconds: 350),
                          curve: Curves.easeOutCubic,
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

class _SlideData {
  final IconData icon;
  final Color accent;
  final String title;
  final String subtitle;
  final String badge;

  const _SlideData({
    required this.icon,
    required this.accent,
    required this.title,
    required this.subtitle,
    required this.badge,
  });
}
