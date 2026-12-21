import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';

class CaptainPrivacyScreen extends ConsumerStatefulWidget {
  const CaptainPrivacyScreen({super.key});

  @override
  ConsumerState<CaptainPrivacyScreen> createState() =>
      _CaptainPrivacyScreenState();
}

class _CaptainPrivacyScreenState extends ConsumerState<CaptainPrivacyScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _notice;
  Map<String, dynamic>? _summary;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(captainApiClientProvider);
      final noticeRes = await api.get(CaptainEndpoints.privacyNotice);
      final summaryRes = await api.get(CaptainEndpoints.privacyDriverSummary);
      if (mounted) {
        setState(() {
          _notice = noticeRes;
          _summary = summaryRes;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Unable to load Captain privacy summary: $e';
          _loading = false;
        });
      }
    }
  }

  Future<void> _toggleConsent(String purposeCode, bool granted) async {
    await ref.read(captainApiClientProvider).post(
      CaptainEndpoints.privacyDriverConsents,
      data: {'purposeCode': purposeCode, 'granted': granted},
    );
    await _load();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            granted
                ? 'Consent granted for $purposeCode'
                : 'Consent withdrawn for $purposeCode',
          ),
        ),
      );
    }
  }

  Future<void> _submitRightsRequest(String type, String title, String hint) async {
    final ctrl = TextEditingController();
    final details = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaptainColors.charcoal,
        title: Text(title),
        content: TextField(
          controller: ctrl,
          maxLines: 3,
          decoration: InputDecoration(hintText: hint),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(
              ctx,
              ctrl.text.trim().isEmpty ? '$title requested' : ctrl.text.trim(),
            ),
            child: const Text('Submit'),
          ),
        ],
      ),
    );
    if (details == null) return;

    await ref.read(captainApiClientProvider).post(
      CaptainEndpoints.privacyDriverRequests,
      data: {'requestType': type, 'details': details},
    );
    await _load();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$type request submitted under DPDP SLA.')),
      );
    }
  }

  Future<void> _exportMyData() async {
    final data = await ref
        .read(captainApiClientProvider)
        .get(CaptainEndpoints.privacyDriverExport);
    await ref.read(captainApiClientProvider).post(
      CaptainEndpoints.privacyDriverRequests,
      data: {'requestType': 'ACCESS', 'details': 'Captain self-service data export'},
    );
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaptainColors.charcoal,
        title: const Text('Captain Data Export (DPDP)'),
        content: SingleChildScrollView(
          child: SelectableText(
            const JsonEncoder.withIndent('  ').convert(data),
            style: const TextStyle(fontSize: 11, color: CaptainColors.silver),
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
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final profile = _summary?['profileSummary'] as Map<String, dynamic>?;
    final counts = _summary?['storedRecordCounts'] as Map<String, dynamic>?;
    final consents = (_summary?['consents'] as List?) ?? [];
    final requests = (_summary?['requests'] as List?) ?? [];
    final dpo = _notice?['dataFiduciary'] as Map<String, dynamic>?;

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Privacy & DPDP Rights')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(_error!,
                        style: const TextStyle(color: CaptainColors.danger)),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: CaptainTheme.cardDecoration(
                          goldAccent: true, radius: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _notice?['title']?.toString() ??
                                'RIDS Privacy Notice',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              color: CaptainColors.gold,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            _notice?['summary']?.toString() ?? '',
                            style: const TextStyle(
                              color: CaptainColors.silver,
                              fontSize: 12,
                              height: 1.4,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'DPO: ${dpo?['dpoEmail'] ?? 'privacy@rids.in'} • ${dpo?['dpoPhone'] ?? '+911800000743'}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: CaptainTheme.cardDecoration(radius: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Personal Data Summary',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Captain: ${profile?['fullName'] ?? '-'} • Phone: ${profile?['phoneMasked'] ?? '-'}',
                            style: const TextStyle(
                                color: CaptainColors.silver, fontSize: 13),
                          ),
                          Text(
                            'Rides: ${counts?['rides'] ?? 0} • KYC Docs: ${counts?['kycDocuments'] ?? 0} • Status: ${profile?['verificationStatus'] ?? '-'}',
                            style: const TextStyle(
                                color: CaptainColors.silverMuted, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Consents & Work GPS Tracking',
                      style:
                          TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                    ),
                    const SizedBox(height: 8),
                    ...consents.map((raw) {
                      final c = raw as Map<String, dynamic>;
                      final code = c['purposeCode'].toString();
                      final requiredCore = c['requiredForCoreService'] == true;
                      final granted = c['granted'] == true;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        decoration: CaptainTheme.cardDecoration(radius: 14),
                        child: SwitchListTile(
                          title: Text(c['title'].toString(),
                              style: const TextStyle(
                                  fontSize: 13, fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            c['description'].toString(),
                            style: const TextStyle(
                                fontSize: 11, color: CaptainColors.silverMuted),
                          ),
                          value: granted,
                          activeThumbColor: CaptainColors.neonGreen,
                          onChanged: requiredCore
                              ? null
                              : (val) => _toggleConsent(code, val),
                        ),
                      );
                    }),
                    const SizedBox(height: 12),
                    const Text(
                      'Captain DPDP Rights',
                      style:
                          TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                    ),
                    const SizedBox(height: 8),
                    _CapRightTile(
                      icon: Icons.download_rounded,
                      title: 'Request Data Access & Export JSON',
                      onTap: _exportMyData,
                    ),
                    _CapRightTile(
                      icon: Icons.edit_note_rounded,
                      title: 'Correct Personal / KYC Information',
                      onTap: () => _submitRightsRequest(
                        'CORRECTION',
                        'Correct Personal Information',
                        'Specify field and corrected detail...',
                      ),
                    ),
                    _CapRightTile(
                      icon: Icons.gavel_rounded,
                      title: 'Submit Privacy Complaint / Grievance',
                      onTap: () => _submitRightsRequest(
                        'GRIEVANCE',
                        'Privacy Grievance',
                        'Describe your privacy issue...',
                      ),
                    ),
                    _CapRightTile(
                      icon: Icons.delete_forever_outlined,
                      title: 'Request Account Deletion (Erasure)',
                      danger: true,
                      onTap: () => _submitRightsRequest(
                        'ERASURE',
                        'Captain Account Deletion',
                        'Reason for erasure (tax/payout ledgers retained per statutory law)...',
                      ),
                    ),
                    if (requests.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      const Text(
                        'Submitted Privacy Requests',
                        style: TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 8),
                      ...requests.map((raw) {
                        final r = raw as Map<String, dynamic>;
                        return ListTile(
                          tileColor: CaptainColors.charcoal,
                          title: Text('${r['request_type']} • ${r['status']}',
                              style: const TextStyle(fontSize: 13)),
                          subtitle: Text(r['details'].toString(),
                              style: const TextStyle(
                                  fontSize: 11,
                                  color: CaptainColors.silverMuted)),
                        );
                      }),
                    ],
                  ],
                ),
    );
  }
}

class _CapRightTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;
  final bool danger;
  const _CapRightTile({
    required this.icon,
    required this.title,
    required this.onTap,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: CaptainTheme.cardDecoration(radius: 14),
      child: ListTile(
        leading: Icon(
          icon,
          color: danger ? CaptainColors.danger : CaptainColors.gold,
        ),
        title: Text(
          title,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: danger ? CaptainColors.danger : CaptainColors.white,
          ),
        ),
        trailing: const Icon(Icons.chevron_right, color: CaptainColors.silver),
        onTap: onTap,
      ),
    );
  }
}
