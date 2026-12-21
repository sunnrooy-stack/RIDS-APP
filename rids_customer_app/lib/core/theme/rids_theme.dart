import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class RidsColors {
  RidsColors._();

  static const Color pureBlack = Color(0xFF000000);
  static const Color charcoal = Color(0xFF111111);
  static const Color elevated = Color(0xFF1A1A1E);
  static const Color surfaceGlass = Color(0xFF141417);
  static const Color white = Color(0xFFFFFFFF);
  static const Color silver = Color(0xFFC0C0C8);
  static const Color silverMuted = Color(0xFF8E8E98);
  static const Color borderSilver = Color(0xFF2B2B33);
  static const Color neonGreen = Color(0xFF00E676);
  static const Color neonGreenSoft = Color(0x2200E676);
  static const Color danger = Color(0xFFFF4D4F);
  static const Color warning = Color(0xFFFFB020);
}

class RidsTheme {
  RidsTheme._();

  static List<BoxShadow> neonGlow({double opacity = 0.28, double blur = 18}) => [
        BoxShadow(
          color: RidsColors.neonGreen.withValues(alpha: opacity),
          blurRadius: blur,
          spreadRadius: 1,
        ),
      ];

  static BoxDecoration luxuryCardDecoration({
    bool highlighted = false,
    double radius = 18,
  }) {
    return BoxDecoration(
      color: RidsColors.charcoal,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: highlighted ? RidsColors.neonGreen : RidsColors.borderSilver,
        width: highlighted ? 1.4 : 1.0,
      ),
      boxShadow: highlighted ? neonGlow(opacity: 0.18, blur: 16) : null,
    );
  }

  static ThemeData darkTheme() {
    final base = ThemeData.dark(useMaterial3: true);
    final textTheme = GoogleFonts.plusJakartaSansTextTheme(base.textTheme).apply(
      bodyColor: RidsColors.white,
      displayColor: RidsColors.white,
    );

    return base.copyWith(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: RidsColors.pureBlack,
      primaryColor: RidsColors.neonGreen,
      colorScheme: const ColorScheme.dark(
        primary: RidsColors.neonGreen,
        onPrimary: RidsColors.pureBlack,
        secondary: RidsColors.silver,
        onSecondary: RidsColors.pureBlack,
        surface: RidsColors.charcoal,
        onSurface: RidsColors.white,
        error: RidsColors.danger,
        onError: RidsColors.white,
      ),
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: RidsColors.pureBlack,
        foregroundColor: RidsColors.white,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: GoogleFonts.plusJakartaSans(
          color: RidsColors.white,
          fontSize: 18,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.2,
        ),
      ),
      cardTheme: CardThemeData(
        color: RidsColors.charcoal,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: RidsColors.borderSilver),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: RidsColors.charcoal,
        hintStyle: const TextStyle(color: RidsColors.silverMuted),
        labelStyle: const TextStyle(color: RidsColors.silver),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: RidsColors.borderSilver),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: RidsColors.neonGreen, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: RidsColors.danger),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: RidsColors.danger, width: 1.5),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: RidsColors.neonGreen,
          foregroundColor: RidsColors.pureBlack,
          minimumSize: const Size(double.infinity, 54),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          textStyle: GoogleFonts.plusJakartaSans(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.4,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: RidsColors.white,
          minimumSize: const Size(double.infinity, 52),
          side: const BorderSide(color: RidsColors.silver, width: 1),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
      ),
      bottomNavigationBarTheme: const BottomNavigationBarThemeData(
        backgroundColor: RidsColors.charcoal,
        selectedItemColor: RidsColors.neonGreen,
        unselectedItemColor: RidsColors.silverMuted,
        type: BottomNavigationBarType.fixed,
        elevation: 8,
      ),
      dividerTheme: const DividerThemeData(
        color: RidsColors.borderSilver,
        thickness: 1,
      ),
    );
  }
}
