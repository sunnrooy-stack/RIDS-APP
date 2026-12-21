import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class RatingScreen extends ConsumerStatefulWidget {
  final String tripId;

  const RatingScreen({super.key, required this.tripId});

  @override
  ConsumerState<RatingScreen> createState() => _RatingScreenState();
}

class _RatingScreenState extends ConsumerState<RatingScreen> {
  int _stars = 5;
  final Set<String> _selectedTags = {};
  final _reviewController = TextEditingController();
  final _safetyController = TextEditingController();
  bool _submitting = false;

  static const _tags = [
    'Polite Driver',
    'Clean Vehicle',
    'Safe Driving',
    'On-Time Pickup',
    'Smooth Route',
  ];

  @override
  void dispose() {
    _reviewController.dispose();
    _safetyController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _submitting = true);
    try {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.ratings,
        data: {
          'tripId': widget.tripId,
          'stars': _stars,
          'feedbackTags': _selectedTags.toList(),
          if (_reviewController.text.trim().isNotEmpty)
            'reviewText': _reviewController.text.trim(),
          if (_safetyController.text.trim().isNotEmpty)
            'safetyFeedback': _safetyController.text.trim(),
        },
      );
      if (mounted) {
        ref.read(bookingFlowProvider.notifier).resetFlow();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Thank you for rating your RIDS ride!')),
        );
        context.go('/home');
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
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Rate Your Ride')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Center(
              child: Text(
                'How was your RIDS journey?',
                style: TextStyle(
                  color: RidsColors.white,
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            const SizedBox(height: 18),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(5, (i) {
                final starVal = i + 1;
                return IconButton(
                  iconSize: 42,
                  onPressed: () => setState(() => _stars = starVal),
                  icon: Icon(
                    starVal <= _stars
                        ? Icons.star_rounded
                        : Icons.star_outline_rounded,
                    color: starVal <= _stars
                        ? RidsColors.neonGreen
                        : RidsColors.silverMuted,
                  ),
                );
              }),
            ),
            const SizedBox(height: 20),
            const Text(
              'DRIVER FEEDBACK',
              style: TextStyle(
                color: RidsColors.silverMuted,
                fontSize: 11,
                fontWeight: FontWeight.w700,
                letterSpacing: 1.2,
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _tags.map((tag) {
                final active = _selectedTags.contains(tag);
                return FilterChip(
                  label: Text(tag),
                  selected: active,
                  selectedColor: RidsColors.neonGreenSoft,
                  checkmarkColor: RidsColors.neonGreen,
                  onSelected: (v) {
                    setState(() {
                      if (v) {
                        _selectedTags.add(tag);
                      } else {
                        _selectedTags.remove(tag);
                      }
                    });
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 18),
            TextField(
              controller: _reviewController,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Written Review (Optional)',
                hintText: 'Share your experience with this driver...',
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _safetyController,
              decoration: const InputDecoration(
                labelText: 'Safety Feedback (Optional)',
                hintText: 'Any safety observations?',
              ),
            ),
            const SizedBox(height: 26),
            RidsPrimaryButton(
              label: 'Submit Review',
              isLoading: _submitting,
              onPressed: _submit,
            ),
            const SizedBox(height: 10),
            Center(
              child: TextButton(
                onPressed: () {
                  ref.read(bookingFlowProvider.notifier).resetFlow();
                  context.go('/home');
                },
                child: const Text(
                  'Skip for now',
                  style: TextStyle(color: RidsColors.silverMuted),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
