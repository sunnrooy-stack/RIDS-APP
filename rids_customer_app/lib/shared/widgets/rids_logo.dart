import 'package:flutter/material.dart';
import '../../core/theme/rids_theme.dart';
import '../../shared/models/rids_models.dart';

class RidsLogo extends StatelessWidget {
  final double size;
  final bool showGlow;

  const RidsLogo({super.key, this.size = 48, this.showGlow = true});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: RidsColors.pureBlack,
        borderRadius: BorderRadius.circular(size * 0.26),
        border: Border.all(
          color: RidsColors.silver.withValues(alpha: 0.45),
          width: 1.4,
        ),
        boxShadow: showGlow
            ? [
                BoxShadow(
                  color: RidsColors.white.withValues(alpha: 0.16),
                  blurRadius: size * 0.36,
                  spreadRadius: 1,
                ),
                BoxShadow(
                  color: RidsColors.neonGreen.withValues(alpha: 0.22),
                  blurRadius: size * 0.45,
                ),
              ]
            : null,
      ),
      child: Padding(
        padding: EdgeInsets.all(size * 0.08),
        child: Image.asset(
          'assets/images/rids_logo.png',
          fit: BoxFit.contain,
        ),
      ),
    );
  }
}

class RidsWordmark extends StatelessWidget {
  final double fontSize;

  const RidsWordmark({super.key, this.fontSize = 22});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        RidsLogo(size: fontSize * 1.55, showGlow: false),
        const SizedBox(width: 10),
        Text(
          'RIDS',
          style: TextStyle(
            color: RidsColors.white,
            fontSize: fontSize,
            fontWeight: FontWeight.w800,
            letterSpacing: 3.2,
          ),
        ),
      ],
    );
  }
}

class RidsVehicleBadge extends StatelessWidget {
  final VehicleCategory category;
  final bool selected;
  final double size;

  const RidsVehicleBadge({
    super.key,
    required this.category,
    this.selected = false,
    this.size = 54,
  });

  @override
  Widget build(BuildContext context) {
    IconData iconData;
    Color tint;
    switch (category) {
      case VehicleCategory.bike:
        iconData = Icons.two_wheeler_rounded;
        tint = RidsColors.neonGreen;
      case VehicleCategory.auto:
        iconData = Icons.electric_rickshaw_rounded;
        tint = const Color(0xFFFFD54F);
      case VehicleCategory.miniCab:
        iconData = Icons.directions_car_filled_rounded;
        tint = RidsColors.white;
      case VehicleCategory.sedan:
        iconData = Icons.local_taxi_rounded;
        tint = RidsColors.silver;
      case VehicleCategory.suv:
        iconData = Icons.airport_shuttle_rounded;
        tint = RidsColors.neonGreen;
    }

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            selected ? RidsColors.neonGreenSoft : RidsColors.elevated,
            RidsColors.pureBlack,
          ],
        ),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: selected ? RidsColors.neonGreen : RidsColors.borderSilver,
        ),
        boxShadow: selected ? RidsTheme.neonGlow(opacity: 0.25, blur: 12) : null,
      ),
      child: Icon(iconData, color: tint, size: size * 0.54),
    );
  }
}

class RidsPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool isLoading;
  final IconData? icon;

  const RidsPrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.isLoading = false,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        boxShadow: onPressed != null && !isLoading
            ? RidsTheme.neonGlow(opacity: 0.24, blur: 16)
            : null,
      ),
      child: ElevatedButton(
        onPressed: isLoading ? null : onPressed,
        child: isLoading
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(
                  strokeWidth: 2.4,
                  color: RidsColors.pureBlack,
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
