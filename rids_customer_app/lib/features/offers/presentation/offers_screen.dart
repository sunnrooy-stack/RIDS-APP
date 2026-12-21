import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';

class OffersScreen extends ConsumerStatefulWidget {
  const OffersScreen({super.key});

  @override
  ConsumerState<OffersScreen> createState() => _OffersScreenState();
}

class _OffersScreenState extends ConsumerState<OffersScreen> {
  List<CouponModel> _coupons = [];
  Map<String, dynamic>? _referral;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadOffers();
  }

  Future<void> _loadOffers() async {
    setState(() => _loading = true);
    try {
      final res = await ref.read(apiClientProvider).get(ApiEndpoints.offers);
      final list = (res['coupons'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _coupons = list
              .map((e) => CouponModel.fromJson(e as Map<String, dynamic>))
              .toList();
          _referral = res['referral'] as Map<String, dynamic>?;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _applyCouponCode(String code) async {
    final booking = ref.read(bookingFlowProvider);
    if (booking.selectedEstimate == null) {
      await Clipboard.setData(ClipboardData(text: code));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Coupon $code copied! Select pickup & drop to apply at checkout.',
            ),
          ),
        );
      }
      return;
    }

    final ok = await ref.read(bookingFlowProvider.notifier).applyCoupon(code);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            ok
                ? 'Coupon $code applied to your active booking!'
                : (ref.read(bookingFlowProvider).error ?? 'Could not apply'),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final referralCode = _referral?['referralCode'] as String? ?? '';
    final shareLink = _referral?['shareLink'] as String? ?? '';
    final totalInvited = (_referral?['totalInvited'] as num? ?? 0).toInt();
    final totalEarned = (_referral?['totalEarned'] as num? ?? 0).toDouble();
    final rewards = (_referral?['rewards'] as List?) ?? [];

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Offers & Referrals')),
      body: RefreshIndicator(
        color: RidsColors.neonGreen,
        onRefresh: _loadOffers,
        child: _loading
            ? const Center(
                child: CircularProgressIndicator(color: RidsColors.neonGreen),
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_referral != null)
                    Container(
                      padding: const EdgeInsets.all(18),
                      decoration: RidsTheme.luxuryCardDecoration(
                        highlighted: true,
                        radius: 20,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'INVITE FRIENDS • EARN ₹50',
                            style: TextStyle(
                              color: RidsColors.neonGreen,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.3,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'Share your RIDS referral code and earn rewards when friends complete their first ride.',
                            style: TextStyle(
                              color: RidsColors.silver,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 14),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 12,
                            ),
                            decoration: BoxDecoration(
                              color: RidsColors.pureBlack,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: RidsColors.borderSilver),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  referralCode,
                                  style: const TextStyle(
                                    color: RidsColors.white,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 2,
                                  ),
                                ),
                                Row(
                                  children: [
                                    IconButton(
                                      icon: const Icon(
                                        Icons.copy_rounded,
                                        color: RidsColors.silver,
                                        size: 20,
                                      ),
                                      onPressed: () {
                                        Clipboard.setData(
                                          ClipboardData(text: referralCode),
                                        );
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          const SnackBar(
                                            content: Text('Referral code copied'),
                                          ),
                                        );
                                      },
                                    ),
                                    IconButton(
                                      icon: const Icon(
                                        Icons.share_rounded,
                                        color: RidsColors.neonGreen,
                                        size: 20,
                                      ),
                                      onPressed: () {
                                        Share.share(
                                          'Ride smarter with RIDS! Use my referral code $referralCode when signing up: $shareLink',
                                        );
                                      },
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 12),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                'Invited: $totalInvited friends',
                                style: const TextStyle(
                                  color: RidsColors.silver,
                                  fontSize: 12,
                                ),
                              ),
                              Text(
                                'Earned: ${RidsFormatters.inr(totalEarned)}',
                                style: const TextStyle(
                                  color: RidsColors.neonGreen,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                          if (rewards.isNotEmpty) ...[
                            const Divider(height: 20),
                            for (final r in rewards)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Text(
                                  '• ${r['friendName']} — ${RidsFormatters.inr(r['rewardAmount'])} (${r['status']})',
                                  style: const TextStyle(
                                    color: RidsColors.silverMuted,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                          ],
                        ],
                      ),
                    ),
                  const SizedBox(height: 20),
                  const Text(
                    'AVAILABLE COUPONS',
                    style: TextStyle(
                      color: RidsColors.silverMuted,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 10),
                  for (final c in _coupons)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(16),
                      decoration: RidsTheme.luxuryCardDecoration(radius: 18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: RidsColors.neonGreenSoft,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: RidsColors.neonGreen
                                        .withValues(alpha: 0.6),
                                  ),
                                ),
                                child: Text(
                                  c.code,
                                  style: const TextStyle(
                                    color: RidsColors.neonGreen,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 1.2,
                                  ),
                                ),
                              ),
                              TextButton(
                                onPressed: () => _applyCouponCode(c.code),
                                child: const Text(
                                  'APPLY',
                                  style: TextStyle(
                                    color: RidsColors.neonGreen,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            c.title,
                            style: const TextStyle(
                              color: RidsColors.white,
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            c.description,
                            style: const TextStyle(
                              color: RidsColors.silver,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Min booking: ${RidsFormatters.inr(c.minBookingAmount)} • Expires ${RidsFormatters.dateTime(c.expiresAt)}',
                            style: const TextStyle(
                              color: RidsColors.silverMuted,
                              fontSize: 11,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}
