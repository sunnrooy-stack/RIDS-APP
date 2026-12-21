import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class SupportScreen extends ConsumerStatefulWidget {
  final String? tripId;
  final String? initialCategory;

  const SupportScreen({super.key, this.tripId, this.initialCategory});

  @override
  ConsumerState<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends ConsumerState<SupportScreen> {
  final _subjectCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  late String _category;
  List<Map<String, dynamic>> _tickets = [];
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory ?? 'RIDE_ISSUE';
    _loadTickets();
  }

  Future<void> _loadTickets() async {
    try {
      final res =
          await ref.read(apiClientProvider).get(ApiEndpoints.supportTickets);
      final list = (res['tickets'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _tickets = list.cast<Map<String, dynamic>>();
        });
      }
    } catch (_) {}
  }

  Future<void> _submitTicket() async {
    if (_subjectCtrl.text.trim().isEmpty || _descCtrl.text.trim().isEmpty) {
      return;
    }
    setState(() => _submitting = true);
    try {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.supportTickets,
        data: {
          if (widget.tripId != null) 'tripId': widget.tripId,
          'category': _category,
          'subject': _subjectCtrl.text.trim(),
          'description': _descCtrl.text.trim(),
        },
      );
      _subjectCtrl.clear();
      _descCtrl.clear();
      await _loadTickets();
      if (mounted) {
        setState(() => _submitting = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Support ticket submitted')),
        );
      }
    } on AppException catch (e) {
      if (mounted) {
        setState(() => _submitting = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  void dispose() {
    _subjectCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Help & Support')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            value: _category,
            dropdownColor: RidsColors.charcoal,
            decoration: const InputDecoration(labelText: 'Issue Category'),
            items: const [
              DropdownMenuItem(value: 'RIDE_ISSUE', child: Text('Ride Issue')),
              DropdownMenuItem(
                value: 'PAYMENT_REFUND',
                child: Text('Payment & Refund'),
              ),
              DropdownMenuItem(value: 'SAFETY', child: Text('Safety Concern')),
              DropdownMenuItem(value: 'LOST_ITEM', child: Text('Lost Item')),
              DropdownMenuItem(value: 'ACCOUNT', child: Text('Account Help')),
            ],
            onChanged: (v) => setState(() => _category = v ?? 'RIDE_ISSUE'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _subjectCtrl,
            decoration: const InputDecoration(
              labelText: 'Subject',
              hintText: 'Brief summary of your issue',
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _descCtrl,
            maxLines: 4,
            decoration: const InputDecoration(
              labelText: 'Details',
              hintText: 'Describe what happened...',
            ),
          ),
          const SizedBox(height: 16),
          RidsPrimaryButton(
            label: 'Submit Ticket',
            isLoading: _submitting,
            onPressed: _submitTicket,
          ),
          const SizedBox(height: 24),
          const Text(
            'YOUR SUPPORT TICKETS',
            style: TextStyle(
              color: RidsColors.silverMuted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          for (final t in _tickets)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              decoration: RidsTheme.luxuryCardDecoration(radius: 14),
              child: ListTile(
                title: Text(
                  t['subject'] as String? ?? '',
                  style: const TextStyle(
                    color: RidsColors.white,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                subtitle: Text(
                  '${t['category']} • ${t['status']} • ${RidsFormatters.dateTime(t['createdAt'] as String? ?? '')}',
                  style: const TextStyle(
                    color: RidsColors.silverMuted,
                    fontSize: 12,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
