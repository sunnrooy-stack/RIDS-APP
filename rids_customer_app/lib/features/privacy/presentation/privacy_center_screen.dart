import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';

class PrivacyCenterScreen extends ConsumerStatefulWidget {
  const PrivacyCenterScreen({super.key});

  @override
  ConsumerState<PrivacyCenterScreen> createState() =>
      _PrivacyCenterScreenState();
}

class _PrivacyCenterScreenState extends ConsumerState<PrivacyCenterScreen> {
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
      final api = ref.read(apiClientProvider);
      final noticeRes = await api.get(ApiEndpoints.privacyNotice);
      final summaryRes = await api.get(ApiEndpoints.privacyCustomerSummary);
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
          _error = 'Unable to load privacy summary: $e';
          _loading = false;
        });
      }
    }
  }

  Future<void> _toggleConsent(String purposeCode, bool granted) async {
    try {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.privacyCustomerConsents,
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
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed: $e')),
        );
      }
    }
  }

  Future<void> _submitRightsRequest(String type, String title, String hint) async {
    final ctrl = TextEditingController();
    final details = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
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

    await ref.read(apiClientProvider).post(
      ApiEndpoints.privacyCustomerRequests,
      data: {'requestType': type, 'details': details},
    );
    await _load();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$type request recorded under DPDP SLA.')),
      );
    }
  }

  Future<void> _exportMyData() async {
    final data = await ref.read(apiClientProvider).get(
          ApiEndpoints.privacyCustomerExport,
        );
    await ref.read(apiClientProvider).post(
      ApiEndpoints.privacyCustomerRequests,
      data: {'requestType': 'ACCESS', 'details': 'Self-service DPDP data export'},
    );
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: const Text('Personal Data Export (DPDP)'),
        content: SingleChildScrollView(
          child: SelectableText(
            const JsonEncoder.withIndent('  ').convert(data),
            style: const TextStyle(fontSize: 11, color: RidsColors.silver),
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

  Future<void> _ageAndGuardianDialog() async {
    final ageCtrl = TextEditingController(text: '24');
    final guardianCtrl = TextEditingController();
    final contactCtrl = TextEditingController();

    final submit = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: RidsColors.charcoal,
        title: const Text('Age & Parental Consent (DPDP Sec 9)'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: ageCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Age (Years)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: guardianCtrl,
                decoration: const InputDecoration(
                  labelText: 'Parent/Guardian Name (if under 18)',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: contactCtrl,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Guardian Mobile (+91... if under 18)',
                ),
              ),
            ],
          ),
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
    if (submit != true) return;

    try {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.privacyCustomerAgeCheck,
        data: {
          'declaredAge': int.tryParse(ageCtrl.text.trim()) ?? 18,
          if (guardianCtrl.text.trim().isNotEmpty)
            'guardianName': guardianCtrl.text.trim(),
          if (contactCtrl.text.trim().isNotEmpty)
            'guardianContact': contactCtrl.text.trim(),
        },
      );
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = _summary?['profileSummary'] as Map<String, dynamic>?;
    final counts = _summary?['storedRecordCounts'] as Map<String, dynamic>?;
    final consents = (_summary?['consents'] as List?) ?? [];
    final requests = (_summary?['requests'] as List?) ?? [];
    final dpo = _notice?['dataFiduciary'] as Map<String, dynamic>?;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Privacy & DPDP Data Rights')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(_error!,
                        style: const TextStyle(color: RidsColors.danger)),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: RidsTheme.luxuryCardDecoration(
                          highlighted: true, radius: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _notice?['title']?.toString() ??
                                'RIDS Privacy Notice',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 15,
                              color: RidsColors.neonGreen,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            _notice?['summary']?.toString() ?? '',
                            style: const TextStyle(
                              color: RidsColors.silver,
                              fontSize: 12,
                              height: 1.4,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'DPO Contact: ${dpo?['dpoEmail'] ?? 'privacy@rids.in'} • ${dpo?['dpoPhone'] ?? '+911800000743'}',
                            style: const TextStyle(
                              color: RidsColors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: RidsTheme.luxuryCardDecoration(radius: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Personal Data Summary',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Name: ${profile?['fullName'] ?? '-'} • Phone: ${profile?['phoneMasked'] ?? '-'}',
                            style: const TextStyle(
                                color: RidsColors.silver, fontSize: 13),
                          ),
                          Text(
                            'Rides: ${counts?['rides'] ?? 0} • Saved Places: ${counts?['savedAddresses'] ?? 0} • Payments: ${counts?['paymentRecords'] ?? 0}',
                            style: const TextStyle(
                                color: RidsColors.silverMuted, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Consents (1-Tap Grant or Withdraw)',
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
                        decoration: RidsTheme.luxuryCardDecoration(radius: 14),
                        child: SwitchListTile(
                          title: Text(c['title'].toString(),
                              style: const TextStyle(
                                  fontSize: 13, fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            requiredCore
                                ? '${c['description']} (Required for active ride service)'
                                : c['description'].toString(),
                            style: const TextStyle(
                                fontSize: 11, color: RidsColors.silverMuted),
                          ),
                          value: granted,
                          activeThumbColor: RidsColors.neonGreen,
                          onChanged: requiredCore
                              ? null
                              : (val) => _toggleConsent(code, val),
                        ),
                      );
                    }),
                    const SizedBox(height: 12),
                    const Text(
                      'Exercise Your DPDP Rights',
                      style:
                          TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                    ),
                    const SizedBox(height: 8),
                    _RightTile(
                      icon: Icons.download_rounded,
                      title: 'Request Data Access & Export JSON',
                      onTap: _exportMyData,
                    ),
                    _RightTile(
                      icon: Icons.edit_note_rounded,
                      title: 'Correct Personal Information',
                      onTap: () => _submitRightsRequest(
                        'CORRECTION',
                        'Correct Personal Information',
                        'Specify field and corrected value...',
                      ),
                    ),
                    _RightTile(
                      icon: Icons.child_care_rounded,
                      title: 'Age & Parental Consent Verification',
                      onTap: _ageAndGuardianDialog,
                    ),
                    _RightTile(
                      icon: Icons.gavel_rounded,
                      title: 'Submit Privacy Complaint / Grievance',
                      onTap: () => _submitRightsRequest(
                        'GRIEVANCE',
                        'Privacy Grievance',
                        'Describe your privacy concern...',
                      ),
                    ),
                    _RightTile(
                      icon: Icons.delete_forever_outlined,
                      title: 'Request Account Deletion (Right to Erasure)',
                      danger: true,
                      onTap: () => _submitRightsRequest(
                        'ERASURE',
                        'Account Deletion Request',
                        'Reason for deleting account (statutory financial ledgers retained per law)...',
                      ),
                    ),
                    if (requests.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      const Text(
                        'Recent Privacy Requests',
                        style: TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 8),
                      ...requests.map((raw) {
                        final r = raw as Map<String, dynamic>;
                        return ListTile(
                          tileColor: RidsColors.charcoal,
                          title: Text(
                            '${r['request_type']} • ${r['status']}',
                            style: const TextStyle(fontSize: 13),
                          ),
                          subtitle: Text(
                            r['details'].toString(),
                            style: const TextStyle(
                                fontSize: 11, color: RidsColors.silverMuted),
                          ),
                        );
                      }),
                    ],
                  ],
                ),
    );
  }
}

class _RightTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;
  final bool danger;

  const _RightTile({
    required this.icon,
    required this.title,
    required this.onTap,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: RidsTheme.luxuryCardDecoration(radius: 14),
      child: ListTile(
        leading: Icon(
          icon,
          color: danger ? RidsColors.danger : RidsColors.neonGreen,
        ),
        title: Text(
          title,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: danger ? RidsColors.danger : RidsColors.white,
          ),
        ),
        trailing: const Icon(Icons.chevron_right, color: RidsColors.silver),
        onTap: onTap,
      ),
    );
  }
}
