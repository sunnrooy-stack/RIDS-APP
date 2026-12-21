import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/app_config.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';

class CaptainSafetyScreen extends ConsumerStatefulWidget {
  final String? tripId;
  const CaptainSafetyScreen({super.key, this.tripId});

  @override
  ConsumerState<CaptainSafetyScreen> createState() =>
      _CaptainSafetyScreenState();
}

class _CaptainSafetyScreenState extends ConsumerState<CaptainSafetyScreen> {
  bool _sending = false;
  String? _sosConfirm;

  Future<void> _sendSos() async {
    setState(() => _sending = true);
    try {
      final pos = await ref
          .read(captainLocationServiceProvider)
          .getCurrentPosition();
      final res = await ref.read(captainApiClientProvider).post(
        CaptainEndpoints.sos,
        data: {
          if (widget.tripId != null) 'tripId': widget.tripId,
          if (pos != null) 'lat': pos.latitude,
          if (pos != null) 'lng': pos.longitude,
          'notes': 'Triggered from RIDS Captain Safety Center',
        },
      );
      if (mounted) {
        setState(() {
          _sending = false;
          _sosConfirm = res['disclaimer'] as String?;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeRide = ref.watch(captainDispatchProvider).activeRide;

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Safety & SOS')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: CaptainColors.danger.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: CaptainColors.danger),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Driver Emergency SOS',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Alerts RIDS Safety Operations Desk immediately with your GPS & trip details. Dial 112 for police or medical emergency.',
                  style: TextStyle(color: CaptainColors.silver, fontSize: 13),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: CaptainColors.danger,
                          foregroundColor: CaptainColors.white,
                        ),
                        onPressed: _sending ? null : _sendSos,
                        child: Text(_sending ? 'Sending...' : 'Trigger SOS'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            launchUrl(Uri(scheme: 'tel', path: '112')),
                        icon: const Icon(Icons.call),
                        label: const Text('Call 112'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (_sosConfirm != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: CaptainTheme.cardDecoration(highlighted: true),
              child: Text(_sosConfirm!),
            ),
          ],
          const SizedBox(height: 16),
          if (activeRide != null)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              decoration: CaptainTheme.cardDecoration(radius: 16),
              child: ListTile(
                leading: const Icon(
                  Icons.share_location,
                  color: CaptainColors.neonGreen,
                ),
                title: const Text('Share Trip Information'),
                subtitle: Text('${activeRide.bookingCode} • ${activeRide.drop.address}'),
                onTap: () => Share.share(
                  'RIDS Captain Active Trip ${activeRide.bookingCode}\n'
                  'Pickup: ${activeRide.pickup.address}\nDrop: ${activeRide.drop.address}',
                ),
              ),
            ),
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            decoration: CaptainTheme.cardDecoration(radius: 16),
            child: ListTile(
              leading: const Icon(
                Icons.report_problem_outlined,
                color: CaptainColors.gold,
              ),
              title: const Text('Report Customer / Trip Issue'),
              onTap: () => context.push('/support?category=CUSTOMER_ISSUE'),
            ),
          ),
          Container(
            decoration: CaptainTheme.cardDecoration(radius: 16),
            child: ListTile(
              leading: const Icon(
                Icons.support_agent_rounded,
                color: CaptainColors.neonGreen,
              ),
              title: const Text('Call Captain Safety Helpline'),
              subtitle: Text(AppConfig.safetySupportPhone),
              onTap: () => launchUrl(
                Uri(scheme: 'tel', path: AppConfig.safetySupportPhone),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
