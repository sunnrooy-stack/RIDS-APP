import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class CaptainSupportScreen extends ConsumerStatefulWidget {
  final String? initialCategory;
  const CaptainSupportScreen({super.key, this.initialCategory});

  @override
  ConsumerState<CaptainSupportScreen> createState() =>
      _CaptainSupportScreenState();
}

class _CaptainSupportScreenState extends ConsumerState<CaptainSupportScreen> {
  final _subjCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _evidenceCtrl = TextEditingController();
  late String _category;
  List<Map<String, dynamic>> _tickets = [];
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory ?? 'PAYOUT';
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await ref
          .read(captainApiClientProvider)
          .get(CaptainEndpoints.supportTickets);
      if (mounted) {
        setState(() {
          _tickets = ((res['tickets'] as List?) ?? [])
              .cast<Map<String, dynamic>>();
        });
      }
    } catch (_) {}
  }

  Future<void> _submit() async {
    if (_subjCtrl.text.trim().isEmpty || _descCtrl.text.trim().isEmpty) return;
    setState(() => _submitting = true);
    try {
      await ref.read(captainApiClientProvider).post(
        CaptainEndpoints.supportTickets,
        data: {
          'category': _category,
          'subject': _subjCtrl.text.trim(),
          'description': _descCtrl.text.trim(),
          if (_evidenceCtrl.text.trim().isNotEmpty)
            'evidenceUrl': _evidenceCtrl.text.trim(),
        },
      );
      _subjCtrl.clear();
      _descCtrl.clear();
      _evidenceCtrl.clear();
      await _load();
      if (mounted) {
        setState(() => _submitting = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Captain support ticket submitted')),
        );
      }
    } catch (_) {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  void dispose() {
    _subjCtrl.dispose();
    _descCtrl.dispose();
    _evidenceCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Help & Support')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: CaptainTheme.cardDecoration(radius: 16),
            child: const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'FREQUENTLY ASKED QUESTIONS',
                  style: TextStyle(
                    color: CaptainColors.gold,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                SizedBox(height: 8),
                Text(
                  '• How do Daily Pro (₹19) & Monthly Pro (₹570) work?\n'
                  '  You pay 0% RIDS platform fee while your Pro pass is active.\n'
                  '• Why can I not go online?\n'
                  '  Ensure KYC & documents are Approved and not expired.',
                  style: TextStyle(color: CaptainColors.silver, fontSize: 12),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            value: _category,
            dropdownColor: CaptainColors.charcoal,
            decoration: const InputDecoration(labelText: 'Category'),
            items: const [
              DropdownMenuItem(value: 'PAYOUT', child: Text('Earnings / Payout')),
              DropdownMenuItem(
                value: 'CUSTOMER_ISSUE',
                child: Text('Customer Issue'),
              ),
              DropdownMenuItem(
                value: 'DOCUMENTS',
                child: Text('Document Verification'),
              ),
              DropdownMenuItem(value: 'SUBSCRIPTION', child: Text('Subscription')),
            ],
            onChanged: (v) => setState(() => _category = v ?? 'PAYOUT'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _subjCtrl,
            decoration: const InputDecoration(labelText: 'Subject'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _descCtrl,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Describe the issue'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _evidenceCtrl,
            decoration: const InputDecoration(
              labelText: 'Evidence / Reference URL (Optional)',
            ),
          ),
          const SizedBox(height: 14),
          CaptainPrimaryButton(
            label: 'Submit Ticket',
            isLoading: _submitting,
            onPressed: _submit,
          ),
          const SizedBox(height: 20),
          for (final t in _tickets)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              decoration: CaptainTheme.cardDecoration(radius: 14),
              child: ListTile(
                title: Text(t['subject'] as String? ?? ''),
                subtitle: Text(
                  '${t['category']} • ${t['status']} • ${CaptainFormatters.dateTime(t['createdAt'] as String? ?? '')}',
                  style: const TextStyle(
                    color: CaptainColors.silverMuted,
                    fontSize: 11,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
