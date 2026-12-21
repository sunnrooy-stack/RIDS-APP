import 'package:flutter/material.dart';
import '../../core/theme/captain_theme.dart';

class CaptainLogo extends StatelessWidget {
  final double size;
  final bool showGlow;

  const CaptainLogo({super.key, this.size = 52, this.showGlow = true});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: CaptainColors.pureBlack,
        borderRadius: BorderRadius.circular(size * 0.28),
        border: Border.all(
          color: CaptainColors.gold.withValues(alpha: 0.7),
          width: 1.5,
        ),
        boxShadow: showGlow
            ? [
                ...CaptainTheme.glow(CaptainColors.gold, opacity: 0.25, blur: 18),
                ...CaptainTheme.glow(
                  CaptainColors.neonGreen,
                  opacity: 0.18,
                  blur: 24,
                ),
              ]
            : null,
      ),
      child: Image.asset(
        'assets/images/rids_logo.png',
        fit: BoxFit.cover,
      ),
    );
  }
}

class CaptainWordmark extends StatelessWidget {
  final double fontSize;

  const CaptainWordmark({super.key, this.fontSize = 18});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CaptainLogo(size: fontSize * 1.65, showGlow: false),
        const SizedBox(width: 10),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'RIDS',
              style: TextStyle(
                color: CaptainColors.white,
                fontSize: fontSize,
                fontWeight: FontWeight.w900,
                letterSpacing: 2.5,
                height: 1.0,
              ),
            ),
            Text(
              'CAPTAIN',
              style: TextStyle(
                color: CaptainColors.gold,
                fontSize: fontSize * 0.56,
                fontWeight: FontWeight.w800,
                letterSpacing: 3.0,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class CaptainPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool isLoading;
  final Color color;
  final IconData? icon;

  const CaptainPrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.isLoading = false,
    this.color = CaptainColors.neonGreen,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        boxShadow: onPressed != null && !isLoading
            ? CaptainTheme.glow(color, opacity: 0.28, blur: 16)
            : null,
      ),
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: CaptainColors.pureBlack,
        ),
        onPressed: isLoading ? null : onPressed,
        child: isLoading
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  color: CaptainColors.pureBlack,
                ),
              )
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 20),
                    const SizedBox(width: 8),
                  ],
                  Text(label),
                ],
              ),
      ),
    );
  }
}
