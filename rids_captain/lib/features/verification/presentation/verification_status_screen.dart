import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class VerificationStatusScreen extends ConsumerWidget {
  const VerificationStatusScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(captainAuthProvider);
    final profile = auth.profile;
    final status = profile?.verificationStatus ?? VerificationStatus.pending;

    Color statusColor;
    IconData icon;
    switch (status) {
      case VerificationStatus.approved:
        statusColor = CaptainColors.neonGreen;
        icon = Icons.verified_rounded;
      case VerificationStatus.rejected:
      case VerificationStatus.expired:
        statusColor = CaptainColors.danger;
        icon = Icons.gpp_bad_rounded;
      case VerificationStatus.pending:
        statusColor = CaptainColors.gold;
        icon = Icons.hourglass_top_rounded;
    }

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Document Verification')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: CaptainTheme.cardDecoration(
              highlighted: status == VerificationStatus.approved,
              goldAccent: status == VerificationStatus.pending,
              radius: 20,
            ),
            child: Column(
              children: [
                Icon(icon, size: 58, color: statusColor),
                const SizedBox(height: 12),
                Text(
                  status.label,
                  style: TextStyle(
                    color: statusColor,
                    fontSize: 22,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  status == VerificationStatus.approved
                      ? 'Your RIDS Captain account is active. You can go online and accept rides.'
                      : 'Unverified or expired accounts cannot go online or accept RIDS rides until approved.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: CaptainColors.silver,
                    fontSize: 13,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          const Text(
            'SUBMITTED DOCUMENTS',
            style: TextStyle(
              color: CaptainColors.silverMuted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          if (profile == null || profile.documents.isEmpty)
            const Text(
              'No KYC documents submitted yet.',
              style: TextStyle(color: CaptainColors.silverMuted),
            )
          else
            for (final doc in profile.documents)
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: CaptainTheme.cardDecoration(radius: 14),
                child: ListTile(
                  leading: Icon(
                    doc.status == 'APPROVED'
                        ? Icons.check_circle
                        : doc.status == 'REJECTED' || doc.status == 'EXPIRED'
                            ? Icons.error
                            : Icons.pending_actions,
                    color: doc.status == 'APPROVED'
                        ? CaptainColors.neonGreen
                        : doc.status == 'REJECTED' || doc.status == 'EXPIRED'
                            ? CaptainColors.danger
                            : CaptainColors.gold,
                  ),
                  title: Text(doc.docType.replaceAll('_', ' ')),
                  subtitle: Text(
                    '${doc.docNumber}${doc.expiryDate != null ? ' • Exp: ${doc.expiryDate}' : ''}',
                    style: const TextStyle(
                      color: CaptainColors.silverMuted,
                      fontSize: 12,
                    ),
                  ),
                  trailing: Text(
                    doc.status,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
          const SizedBox(height: 18),
          if (status != VerificationStatus.approved) ...[
            CaptainPrimaryButton(
              label: 'Sandbox: Approve KYC for Testing',
              color: CaptainColors.gold,
              isLoading: auth.isLoading,
              onPressed: () async {
                final ok = await ref
                    .read(captainAuthProvider.notifier)
                    .sandboxApproveVerification();
                if (ok && context.mounted) {
                  context.go('/home');
                }
              },
            ),
            const SizedBox(height: 10),
          ],
          OutlinedButton(
            onPressed: () => context.push('/register'),
            child: const Text('Update Documents / Vehicle'),
          ),
          const SizedBox(height: 10),
          if (status == VerificationStatus.approved)
            CaptainPrimaryButton(
              label: 'Go to Captain Dashboard',
              onPressed: () => context.go('/home'),
            ),
        ],
      ),
    );
  }
}
