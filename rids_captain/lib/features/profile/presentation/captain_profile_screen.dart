import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';

class CaptainProfileScreen extends ConsumerWidget {
  const CaptainProfileScreen({super.key});

  Future<void> _languageSheet(BuildContext context, WidgetRef ref) async {
    final current = ref.read(captainLanguageProvider);
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: CaptainColors.charcoal,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text(
                'Select Language',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
            ),
            ListTile(
              title: const Text('English'),
              trailing: current == 'en'
                  ? const Icon(Icons.check_circle, color: CaptainColors.neonGreen)
                  : null,
              onTap: () async {
                await ref
                    .read(captainLanguageProvider.notifier)
                    .setLanguage('en');
                if (ctx.mounted) Navigator.pop(ctx);
              },
            ),
            ListTile(
              title: const Text('हिन्दी (Hindi)'),
              trailing: current == 'hi'
                  ? const Icon(Icons.check_circle, color: CaptainColors.neonGreen)
                  : null,
              onTap: () async {
                await ref
                    .read(captainLanguageProvider.notifier)
                    .setLanguage('hi');
                if (ctx.mounted) Navigator.pop(ctx);
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(captainAuthProvider).profile;
    final lang = ref.watch(captainLanguageProvider);

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Profile')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: CaptainTheme.cardDecoration(goldAccent: true, radius: 20),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 32,
                  backgroundColor: CaptainColors.elevated,
                  child: Text(
                    (profile?.fullName.isNotEmpty == true)
                        ? profile!.fullName[0].toUpperCase()
                        : 'C',
                    style: const TextStyle(
                      color: CaptainColors.gold,
                      fontSize: 24,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        profile?.fullName ?? 'RIDS Captain',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        '${profile?.phone ?? ''} • ★ ${(profile?.rating ?? 5.0).toStringAsFixed(1)} (${profile?.completedRidesCount ?? 0} rides)',
                        style: const TextStyle(
                          color: CaptainColors.silver,
                          fontSize: 12,
                        ),
                      ),
                      Text(
                        '${profile?.vehicleModel ?? ''} • ${profile?.registrationNumber ?? ''} • ${profile?.workingCity ?? ''}',
                        style: const TextStyle(
                          color: CaptainColors.gold,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          _Tile(
            icon: Icons.verified_user_outlined,
            title:
                'KYC & Verification (${profile?.verificationStatus.label ?? 'Pending'})',
            onTap: () => context.push('/verification'),
          ),
          _Tile(
            icon: Icons.directions_car_outlined,
            title: 'Edit Vehicle & KYC Details',
            onTap: () => context.push('/register'),
          ),
          _Tile(
            icon: Icons.bolt_rounded,
            title: 'Smart Auto-Accept Preferences',
            onTap: () => context.push('/auto-accept'),
          ),
          _Tile(
            icon: Icons.account_balance_wallet_outlined,
            title: 'Captain Wallet & Financial Ledger',
            onTap: () => context.push('/wallet'),
          ),
          _Tile(
            icon: Icons.shield_outlined,
            title: 'Safety & SOS Center',
            onTap: () => context.push('/safety'),
          ),
          _Tile(
            icon: Icons.support_agent_rounded,
            title: 'Help & Support',
            onTap: () => context.push('/support'),
          ),
          _Tile(
            icon: Icons.notifications_none_rounded,
            title: 'Notifications',
            onTap: () => context.push('/notifications'),
          ),
          _Tile(
            icon: Icons.privacy_tip_outlined,
            title: 'Privacy & DPDP Data Rights',
            onTap: () => context.push('/privacy'),
          ),
          _Tile(
            icon: Icons.translate_rounded,
            title: 'Language (${lang.toUpperCase()})',
            onTap: () => _languageSheet(context, ref),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () async {
              await ref.read(captainAuthProvider.notifier).logout();
              if (context.mounted) context.go('/login');
            },
            icon: const Icon(Icons.logout, color: CaptainColors.danger),
            label: const Text(
              'Logout',
              style: TextStyle(color: CaptainColors.danger),
            ),
          ),
        ],
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;
  const _Tile({required this.icon, required this.title, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: CaptainTheme.cardDecoration(radius: 14),
      child: ListTile(
        leading: Icon(icon, color: CaptainColors.gold),
        title: Text(
          title,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        trailing: const Icon(Icons.chevron_right, color: CaptainColors.silver),
        onTap: onTap,
      ),
    );
  }
}
