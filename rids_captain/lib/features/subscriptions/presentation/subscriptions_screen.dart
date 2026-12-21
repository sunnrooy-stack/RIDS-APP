import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/app_config.dart';
import '../../../core/config/formatters.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class SubscriptionsScreen extends ConsumerStatefulWidget {
  const SubscriptionsScreen({super.key});

  @override
  ConsumerState<SubscriptionsScreen> createState() =>
      _SubscriptionsScreenState();
}

class _SubscriptionsScreenState extends ConsumerState<SubscriptionsScreen> {
  List<SubscriptionPlan> _plans = [];
  ActiveSubscription? _active;
  List<Map<String, dynamic>> _history = [];
  bool _loading = true;
  bool _processing = false;
  Razorpay? _razorpay;
  String? _pendingSubId;
  String? _pendingOrderId;

  @override
  void initState() {
    super.initState();
    _initRazorpay();
    _load();
  }

  void _initRazorpay() {
    try {
      _razorpay = Razorpay();
      _razorpay!.on(Razorpay.EVENT_PAYMENT_SUCCESS, _onRazorpaySuccess);
      _razorpay!.on(Razorpay.EVENT_PAYMENT_ERROR, _onRazorpayError);
    } catch (_) {}
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await ref
          .read(captainApiClientProvider)
          .get(CaptainEndpoints.subscriptionPlans);
      if (mounted) {
        setState(() {
          _plans = ((res['plans'] as List?) ?? [])
              .map((e) => SubscriptionPlan.fromJson(e as Map<String, dynamic>))
              .toList();
          _active = res['activeSubscription'] != null
              ? ActiveSubscription.fromJson(
                  res['activeSubscription'] as Map<String, dynamic>,
                )
              : null;
          _history = ((res['history'] as List?) ?? [])
              .cast<Map<String, dynamic>>();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _subscribe(SubscriptionPlan plan) async {
    final consented = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaptainColors.charcoal,
        title: Text('Confirm ${plan.name}'),
        content: Text(
          plan.priceInr == 0
              ? 'Switch to FREE Plan (₹0, 15% platform fee per ride)?'
              : 'Do you authorize a one-time payment of ${CaptainFormatters.inr(plan.priceInr)} for ${plan.name} (${plan.durationDays} days)? No auto-debit is charged without your consent.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('I Consent & Proceed'),
          ),
        ],
      ),
    );
    if (consented != true) return;

    setState(() => _processing = true);
    try {
      final api = ref.read(captainApiClientProvider);
      final order = await api.post(
        CaptainEndpoints.subscribe,
        data: {
          'planCode': plan.code,
          'paymentMethod': 'UPI',
          'consentAccepted': true,
        },
      );

      if (order['requiresPayment'] != true) {
        await _load();
        await ref.read(captainAuthProvider.notifier).refreshProfile();
        if (mounted) {
          setState(() => _processing = false);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('${plan.name} activated!')),
          );
        }
        return;
      }

      _pendingSubId = order['subscriptionId'] as String;
      _pendingOrderId = order['providerOrderId'] as String;
      final provider = order['provider'] as String? ?? 'sandbox';

      if (provider == 'razorpay' &&
          AppConfig.razorpayKeyId.isNotEmpty &&
          !AppConfig.razorpayKeyId.contains('your_key')) {
        _razorpay?.open({
          'key': order['gatewayKeyId'] ?? AppConfig.razorpayKeyId,
          'amount': order['amountPaise'],
          'name': 'RIDS Captain Subscription',
          'order_id': _pendingOrderId,
          'currency': 'INR',
        });
      } else {
        await _sandboxPaySheet(
          plan: plan,
          subId: _pendingSubId!,
          orderId: _pendingOrderId!,
        );
      }
    } on CaptainException catch (e) {
      if (mounted) {
        setState(() => _processing = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _sandboxPaySheet({
    required SubscriptionPlan plan,
    required String subId,
    required String orderId,
  }) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: CaptainColors.charcoal,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Razorpay Sandbox • ${plan.name}',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Amount: ${CaptainFormatters.inr(plan.priceInr)} • Order: $orderId',
              style: const TextStyle(color: CaptainColors.silver),
            ),
            const SizedBox(height: 18),
            CaptainPrimaryButton(
              label: 'Confirm & Pay ${CaptainFormatters.inr(plan.priceInr)}',
              color: CaptainColors.gold,
              onPressed: () => Navigator.pop(ctx, 'ok'),
            ),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: () => Navigator.pop(ctx, 'fail'),
              child: const Text('Simulate Failure'),
            ),
          ],
        ),
      ),
    );

    final api = ref.read(captainApiClientProvider);
    if (choice == 'ok') {
      final payId = 'pay_sub_${DateTime.now().millisecondsSinceEpoch}';
      final sig = await api.post(
        CaptainEndpoints.subscriptionSandboxSign,
        data: {'orderId': orderId, 'paymentId': payId},
      );
      await api.post(
        CaptainEndpoints.verifySubscription,
        data: {
          'subscriptionId': subId,
          'providerOrderId': orderId,
          'providerPaymentId': payId,
          'signature': sig['signature'],
        },
      );
      await _load();
      await ref.read(captainAuthProvider.notifier).refreshProfile();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('${plan.name} verified & activated!')),
        );
      }
    } else {
      await api.post(
        CaptainEndpoints.verifySubscription,
        data: {
          'subscriptionId': subId,
          'providerOrderId': orderId,
          'simulateFailure': true,
        },
      );
      await _load();
    }
    if (mounted) setState(() => _processing = false);
  }

  Future<void> _onRazorpaySuccess(PaymentSuccessResponse res) async {
    if (_pendingSubId == null || _pendingOrderId == null) return;
    await ref.read(captainApiClientProvider).post(
      CaptainEndpoints.verifySubscription,
      data: {
        'subscriptionId': _pendingSubId,
        'providerOrderId': _pendingOrderId,
        'providerPaymentId': res.paymentId,
        'signature': res.signature,
      },
    );
    await _load();
    await ref.read(captainAuthProvider.notifier).refreshProfile();
    if (mounted) setState(() => _processing = false);
  }

  Future<void> _onRazorpayError(PaymentFailureResponse res) async {
    if (_pendingSubId != null && _pendingOrderId != null) {
      await ref.read(captainApiClientProvider).post(
        CaptainEndpoints.verifySubscription,
        data: {
          'subscriptionId': _pendingSubId,
          'providerOrderId': _pendingOrderId,
          'simulateFailure': true,
        },
      );
    }
    if (mounted) setState(() => _processing = false);
  }

  @override
  void dispose() {
    _razorpay?.clear();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Subscriptions')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(
                child: CircularProgressIndicator(color: CaptainColors.neonGreen),
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_active != null)
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: CaptainTheme.cardDecoration(
                        highlighted: true,
                        radius: 18,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'ACTIVE PLAN',
                            style: TextStyle(
                              color: CaptainColors.neonGreen,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _active!.planName,
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          Text(
                            'Platform Fee: ${_active!.platformFeePercent.toStringAsFixed(0)}%${_active!.expiresAt != null ? ' • Expires ${CaptainFormatters.dateTime(_active!.expiresAt!)}' : ''}',
                            style: const TextStyle(
                              color: CaptainColors.silver,
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 16),
                  for (final plan in _plans)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(16),
                      decoration: CaptainTheme.cardDecoration(
                        goldAccent: plan.code == 'MONTHLY_PRO',
                        highlighted: _active?.planCode == plan.code,
                        radius: 18,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                plan.name,
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              Text(
                                '${CaptainFormatters.inr(plan.priceInr)} / ${plan.durationDays}d',
                                style: const TextStyle(
                                  color: CaptainColors.gold,
                                  fontSize: 17,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            plan.description,
                            style: const TextStyle(
                              color: CaptainColors.silver,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 8),
                          for (final f in plan.features)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 3),
                              child: Text(
                                '✓ $f',
                                style: const TextStyle(
                                  color: CaptainColors.neonGreen,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          const SizedBox(height: 12),
                          CaptainPrimaryButton(
                            label: _active?.planCode == plan.code
                                ? 'Renew ${plan.name}'
                                : 'Activate ${plan.name}',
                            color: plan.priceInr > 0
                                ? CaptainColors.gold
                                : CaptainColors.neonGreen,
                            isLoading: _processing,
                            onPressed: () => _subscribe(plan),
                          ),
                        ],
                      ),
                    ),
                  if (_history.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    const Text(
                      'SUBSCRIPTION PAYMENT HISTORY',
                      style: TextStyle(
                        color: CaptainColors.silverMuted,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    for (final h in _history)
                      ListTile(
                        title: Text(
                          '${h['planName']} • ${CaptainFormatters.inr(h['amountInr'] ?? 0)}',
                        ),
                        subtitle: Text(
                          '${h['status']} • ${CaptainFormatters.dateTime(h['createdAt'] as String? ?? '')}',
                          style: const TextStyle(
                            color: CaptainColors.silverMuted,
                            fontSize: 11,
                          ),
                        ),
                      ),
                  ],
                ],
              ),
      ),
    );
  }
}
