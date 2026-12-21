import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';

class SafetyScreen extends ConsumerStatefulWidget {
  final String? tripId;

  const SafetyScreen({super.key, this.tripId});

  @override
  ConsumerState<SafetyScreen> createState() => _SafetyScreenState();
}

class _SafetyScreenState extends ConsumerState<SafetyScreen> {
  List<EmergencyContact> _contacts = [];
  bool _loadingContacts = true;
  bool _sendingSos = false;
  Map<String, dynamic>? _sosResult;

  @override
  void initState() {
    super.initState();
    _loadContacts();
  }

  Future<void> _loadContacts() async {
    try {
      final res =
          await ref.read(apiClientProvider).get(ApiEndpoints.emergencyContacts);
      final list = (res['contacts'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _contacts = list
              .map((e) => EmergencyContact.fromJson(e as Map<String, dynamic>))
              .toList();
          _loadingContacts = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingContacts = false);
    }
  }

  Future<void> _triggerSos() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: const Text('Trigger RIDS Safety SOS?'),
        content: const Text(
          'This immediately sends an escalated alert with your GPS coordinates to the RIDS Safety Operations Desk and logs an emergency support ticket.\n\nFor police or medical emergencies in India, dial 112 directly.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: RidsColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Send SOS Alert'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _sendingSos = true);
    try {
      final pos =
          await ref.read(locationServiceProvider).getCurrentPosition();
      final res = await ref.read(apiClientProvider).post(
        ApiEndpoints.safetySos,
        data: {
          if (widget.tripId != null) 'tripId': widget.tripId,
          if (pos != null) 'lat': pos.latitude,
          if (pos != null) 'lng': pos.longitude,
          'notes': 'Triggered from RIDS Customer Safety Center',
        },
      );
      if (mounted) {
        setState(() {
          _sendingSos = false;
          _sosResult = res;
        });
      }
    } on AppException catch (e) {
      if (mounted) {
        setState(() => _sendingSos = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _addContactDialog() async {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final relCtrl = TextEditingController();

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: const Text('Add Emergency Contact'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Contact Name'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Phone (+91...)'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: relCtrl,
              decoration: const InputDecoration(labelText: 'Relationship'),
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

    if (saved == true &&
        nameCtrl.text.trim().isNotEmpty &&
        phoneCtrl.text.trim().isNotEmpty) {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.emergencyContacts,
        data: {
          'name': nameCtrl.text.trim(),
          'phone': phoneCtrl.text.trim(),
          'relationship': relCtrl.text.trim(),
        },
      );
      _loadContacts();
    }
  }

  Future<void> _dial(String number) async {
    final uri = Uri(scheme: 'tel', path: number);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeTrip = ref.watch(bookingFlowProvider).activeTrip;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('RIDS Safety Center')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: RidsColors.danger.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: RidsColors.danger.withValues(alpha: 0.6)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.sos_rounded, color: RidsColors.danger, size: 28),
                    SizedBox(width: 10),
                    Text(
                      'Emergency Assistance',
                      style: TextStyle(
                        color: RidsColors.white,
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                const Text(
                  'SOS alerts notify the RIDS 24×7 Operational Safety Desk with your live GPS & trip details. Dial 112 for direct police/ambulance dispatch.',
                  style: TextStyle(color: RidsColors.silver, fontSize: 13),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: RidsColors.danger,
                          foregroundColor: RidsColors.white,
                        ),
                        onPressed: _sendingSos ? null : _triggerSos,
                        child: _sendingSos
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: RidsColors.white,
                                ),
                              )
                            : const Text('Alert RIDS Safety'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => _dial('112'),
                        icon: const Icon(Icons.call, color: RidsColors.white),
                        label: const Text('Call 112'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (_sosResult != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: RidsTheme.luxuryCardDecoration(
                highlighted: true,
                radius: 14,
              ),
              child: Text(
                'SOS Alert Logged (ID: ${(_sosResult!['alertId'] as String).substring(0, 8)}).\n'
                '${_sosResult!['disclaimer']}',
                style: const TextStyle(color: RidsColors.white, fontSize: 12),
              ),
            ),
          ],
          const SizedBox(height: 18),
          if (activeTrip != null)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              decoration: RidsTheme.luxuryCardDecoration(radius: 16),
              child: ListTile(
                leading: const Icon(
                  Icons.share_location_rounded,
                  color: RidsColors.neonGreen,
                ),
                title: const Text('Share Live Trip & Driver Details'),
                subtitle: Text(
                  '${activeTrip.bookingCode} • ${activeTrip.driver?.registrationNumber ?? 'Active ride'}',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Share.share(
                    'RIDS Live Trip ${activeTrip.bookingCode}\n'
                    'Pickup: ${activeTrip.pickup.address}\n'
                    'Drop: ${activeTrip.drop.address}\n'
                    'Driver: ${activeTrip.driver?.fullName ?? 'Pending'} '
                    '(${activeTrip.driver?.vehicleModel ?? ''} - ${activeTrip.driver?.registrationNumber ?? ''})\n'
                    'Share Token: ${activeTrip.shareToken}',
                  );
                },
              ),
            ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'EMERGENCY CONTACTS',
                style: TextStyle(
                  color: RidsColors.silverMuted,
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 1.2,
                ),
              ),
              TextButton.icon(
                onPressed: _addContactDialog,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add'),
              ),
            ],
          ),
          if (_loadingContacts)
            const Center(
              child: CircularProgressIndicator(color: RidsColors.neonGreen),
            )
          else if (_contacts.isEmpty)
            const Text(
              'Add trusted family or friends for quick trip sharing and SOS alerts.',
              style: TextStyle(color: RidsColors.silverMuted, fontSize: 13),
            )
          else
            for (final c in _contacts)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                decoration: RidsTheme.luxuryCardDecoration(radius: 14),
                child: ListTile(
                  leading: const Icon(
                    Icons.contact_phone_outlined,
                    color: RidsColors.neonGreen,
                  ),
                  title: Text(c.name),
                  subtitle: Text('${c.phone} ${c.relationship ?? ''}'),
                  trailing: IconButton(
                    icon: const Icon(Icons.delete_outline, color: RidsColors.danger),
                    onPressed: () async {
                      await ref.read(apiClientProvider).delete(
                            ApiEndpoints.emergencyContactById(c.id),
                          );
                      _loadContacts();
                    },
                  ),
                ),
              ),
          const SizedBox(height: 16),
          Container(
            decoration: RidsTheme.luxuryCardDecoration(radius: 16),
            child: ListTile(
              leading: const Icon(Icons.report_problem_outlined, color: RidsColors.warning),
              title: const Text('Report a Safety Incident'),
              subtitle: const Text('Submit a priority report to RIDS Safety Team'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.push('/support?category=SAFETY'),
            ),
          ),
          const SizedBox(height: 10),
          Container(
            decoration: RidsTheme.luxuryCardDecoration(radius: 16),
            child: ListTile(
              leading: const Icon(Icons.support_agent_rounded, color: RidsColors.neonGreen),
              title: const Text('Call RIDS Safety Helpline'),
              subtitle: Text(AppConfig.safetySupportPhone),
              trailing: const Icon(Icons.call),
              onTap: () => _dial(AppConfig.safetySupportPhone),
            ),
          ),
        ],
      ),
    );
  }
}
