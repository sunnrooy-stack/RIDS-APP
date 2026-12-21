import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  Future<void> _editProfileDialog(BuildContext context, WidgetRef ref) async {
    final user = ref.read(authStateProvider).user;
    final nameCtrl = TextEditingController(text: user?.fullName ?? '');
    final emailCtrl = TextEditingController(text: user?.email ?? '');

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: const Text('Edit Profile'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Full Name'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: emailCtrl,
              decoration: const InputDecoration(labelText: 'Email Address'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );

    if (ok == true) {
      await ref.read(authStateProvider.notifier).updateProfile(
            fullName: nameCtrl.text.trim(),
            email: emailCtrl.text.trim(),
          );
    }
  }

  Future<void> _languageSheet(BuildContext context, WidgetRef ref) async {
    final current = ref.read(languageProvider);
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: RidsColors.charcoal,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text(
                'Select App Language',
                style: TextStyle(
                  color: RidsColors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            for (final lang in RidsStrings.supportedLanguages)
              ListTile(
                title: Text('${lang.nativeName} (${lang.name})'),
                trailing: current == lang.code
                    ? const Icon(Icons.check_circle, color: RidsColors.neonGreen)
                    : null,
                onTap: () async {
                  await ref
                      .read(languageProvider.notifier)
                      .setLanguage(lang.code);
                  if (ctx.mounted) Navigator.pop(ctx);
                },
              ),
            const SizedBox(height: 12),
          ],
        ),
      ),
    );
  }

  void _showLegalDialog(BuildContext context, String title, String content) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: Text(title),
        content: SingleChildScrollView(
          child: Text(
            content,
            style: const TextStyle(color: RidsColors.silver, height: 1.5),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authStateProvider).user;
    final lang = ref.watch(languageProvider);

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: Text(RidsStrings.t(lang, 'account'))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: RidsTheme.luxuryCardDecoration(
              highlighted: true,
              radius: 20,
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 32,
                  backgroundColor: RidsColors.elevated,
                  child: Text(
                    (user?.fullName?.isNotEmpty == true)
                        ? user!.fullName![0].toUpperCase()
                        : 'R',
                    style: const TextStyle(
                      color: RidsColors.neonGreen,
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        user?.fullName ?? 'RIDS Customer',
                        style: const TextStyle(
                          color: RidsColors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        user?.phone ?? '',
                        style: const TextStyle(
                          color: RidsColors.silver,
                          fontSize: 13,
                        ),
                      ),
                      if (user?.email != null && user!.email!.isNotEmpty)
                        Text(
                          user.email!,
                          style: const TextStyle(
                            color: RidsColors.silverMuted,
                            fontSize: 12,
                          ),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(
                    Icons.edit_outlined,
                    color: RidsColors.neonGreen,
                  ),
                  onPressed: () => _editProfileDialog(context, ref),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _AccountTile(
            icon: Icons.place_outlined,
            title: 'Saved Addresses (Home / Work)',
            onTap: () => context.push('/locations?saveType=HOME'),
          ),
          _AccountTile(
            icon: Icons.account_balance_wallet_outlined,
            title: 'Payment Methods & History',
            onTap: () => context.push('/payments'),
          ),
          _AccountTile(
            icon: Icons.notifications_none_rounded,
            title: 'Notifications',
            onTap: () => context.push('/notifications'),
          ),
          _AccountTile(
            icon: Icons.shield_outlined,
            title: 'Safety & Emergency Contacts',
            onTap: () => context.push('/safety'),
          ),
          _AccountTile(
            icon: Icons.support_agent_rounded,
            title: 'Help & Support',
            onTap: () => context.push('/support'),
          ),
          _AccountTile(
            icon: Icons.translate_rounded,
            title: '${RidsStrings.t(lang, 'language')} (${lang.toUpperCase()})',
            onTap: () => _languageSheet(context, ref),
          ),
          _AccountTile(
            icon: Icons.privacy_tip_outlined,
            title: 'Privacy & DPDP Data Rights',
            onTap: () => context.push('/privacy'),
          ),
          _AccountTile(
            icon: Icons.policy_outlined,
            title: 'Privacy Policy Summary',
            onTap: () => _showLegalDialog(
              context,
              'RIDS Privacy Policy',
              'RIDS collects your mobile number, trip pickup/drop locations, and real-time GPS only during active ride requests and trips to connect you with drivers and provide safety tracking. Tokens are encrypted on-device.',
            ),
          ),
          _AccountTile(
            icon: Icons.description_outlined,
            title: 'Terms and Conditions',
            onTap: () => _showLegalDialog(
              context,
              'RIDS Terms & Conditions',
              'RIDS connects passengers with independent Bike, Auto, and Cab partners across India. Fares are calculated transparently via the RIDS backend and settled via authorized payment partners or Cash.',
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () async {
              ref.read(bookingFlowProvider.notifier).resetFlow();
              ref.invalidate(savedPlacesProvider);
              await ref.read(authStateProvider.notifier).logout();
              if (context.mounted) context.go('/login');
            },
            icon: const Icon(Icons.logout_rounded, color: RidsColors.danger),
            label: Text(
              RidsStrings.t(lang, 'logout'),
              style: const TextStyle(color: RidsColors.danger),
            ),
          ),
        ],
      ),
    );
  }
}

class _AccountTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;

  const _AccountTile({
    required this.icon,
    required this.title,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: RidsTheme.luxuryCardDecoration(radius: 14),
      child: ListTile(
        leading: Icon(icon, color: RidsColors.neonGreen),
        title: Text(
          title,
          style: const TextStyle(
            color: RidsColors.white,
            fontWeight: FontWeight.w600,
            fontSize: 14,
          ),
        ),
        trailing: const Icon(Icons.chevron_right, color: RidsColors.silver),
        onTap: onTap,
      ),
    );
  }
}
