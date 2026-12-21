import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class CaptainColors {
  CaptainColors._();

  static const Color pureBlack = Color(0xFF000000);
  static const Color charcoal = Color(0xFF111111);
  static const Color elevated = Color(0xFF1A1A1F);
  static const Color white = Color(0xFFFFFFFF);
  static const Color silver = Color(0xFFC4C4CC);
  static const Color silverMuted = Color(0xFF8C8C96);
  static const Color border = Color(0xFF2B2B33);
  static const Color neonGreen = Color(0xFF00E676);
  static const Color neonGreenSoft = Color(0x2200E676);
  static const Color gold = Color(0xFFFFD54F);
  static const Color goldDeep = Color(0xFFD4AF37);
  static const Color goldSoft = Color(0x22FFD54F);
  static const Color danger = Color(0xFFFF4D4F);
  static const Color warning = Color(0xFFFFB020);
}

class CaptainTheme {
  CaptainTheme._();

  static List<BoxShadow> glow(Color color, {double opacity = 0.25, double blur = 18}) => [
        BoxShadow(
          color: color.withValues(alpha: opacity),
          blurRadius: blur,
          spreadRadius: 1,
        ),
      ];

  static BoxDecoration cardDecoration({
    bool highlighted = false,
    bool goldAccent = false,
    double radius = 18,
  }) {
    final borderColor = goldAccent
        ? CaptainColors.gold
        : highlighted
            ? CaptainColors.neonGreen
            : CaptainColors.border;
    return BoxDecoration(
      color: CaptainColors.charcoal,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: borderColor,
        width: (highlighted || goldAccent) ? 1.4 : 1.0,
      ),
      boxShadow: goldAccent
          ? glow(CaptainColors.gold, opacity: 0.16, blur: 16)
          : highlighted
              ? glow(CaptainColors.neonGreen, opacity: 0.16, blur: 16)
              : null,
    );
  }

  static ThemeData darkTheme() {
    final base = ThemeData.dark(useMaterial3: true);
    final textTheme =
        GoogleFonts.plusJakartaSansTextTheme(base.textTheme).apply(
      bodyColor: CaptainColors.white,
      displayColor: CaptainColors.white,
    );

    return base.copyWith(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: CaptainColors.pureBlack,
      primaryColor: CaptainColors.neonGreen,
      colorScheme: const ColorScheme.dark(
        primary: CaptainColors.neonGreen,
        onPrimary: CaptainColors.pureBlack,
        secondary: CaptainColors.gold,
        onSecondary: CaptainColors.pureBlack,
        surface: CaptainColors.charcoal,
        onSurface: CaptainColors.white,
        error: CaptainColors.danger,
        onError: CaptainColors.white,
      ),
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: CaptainColors.pureBlack,
        foregroundColor: CaptainColors.white,
        elevation: 0,
        titleTextStyle: GoogleFonts.plusJakartaSans(
          color: CaptainColors.white,
          fontSize: 18,
          fontWeight: FontWeight.w800,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: CaptainColors.charcoal,
        hintStyle: const TextStyle(color: CaptainColors.silverMuted),
        labelStyle: const TextStyle(color: CaptainColors.silver),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: CaptainColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide:
              const BorderSide(color: CaptainColors.neonGreen, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: CaptainColors.danger),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: CaptainColors.neonGreen,
          foregroundColor: CaptainColors.pureBlack,
          minimumSize: const Size(double.infinity, 54),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          textStyle: GoogleFonts.plusJakartaSans(
            fontSize: 15,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: CaptainColors.white,
          minimumSize: const Size(double.infinity, 50),
          side: const BorderSide(color: CaptainColors.silver),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
      ),
      bottomNavigationBarTheme: const BottomNavigationBarThemeData(
        backgroundColor: CaptainColors.charcoal,
        selectedItemColor: CaptainColors.neonGreen,
        unselectedItemColor: CaptainColors.silverMuted,
        type: BottomNavigationBarType.fixed,
      ),
      dividerTheme: const DividerThemeData(color: CaptainColors.border),
    );
  }
}
