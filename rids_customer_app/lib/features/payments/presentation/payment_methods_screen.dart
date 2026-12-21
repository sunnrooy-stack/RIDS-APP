import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class PaymentMethodsScreen extends ConsumerStatefulWidget {
  final String? tripId;

  const PaymentMethodsScreen({super.key, this.tripId});

  @override
  ConsumerState<PaymentMethodsScreen> createState() =>
      _PaymentMethodsScreenState();
}

class _PaymentMethodsScreenState extends ConsumerState<PaymentMethodsScreen> {
  Razorpay? _razorpay;
  List<PaymentRecord> _history = [];
  bool _loadingHistory = false;
  bool _processing = false;
  String? _pendingPaymentId;
  String? _pendingOrderId;
  String? _statusMessage;
  bool _paymentFailed = false;

  @override
  void initState() {
    super.initState();
    _initRazorpay();
    _loadHistory();
  }

  void _initRazorpay() {
    try {
      _razorpay = Razorpay();
      _razorpay!.on(Razorpay.EVENT_PAYMENT_SUCCESS, _handleRazorpaySuccess);
      _razorpay!.on(Razorpay.EVENT_PAYMENT_ERROR, _handleRazorpayError);
    } catch (_) {}
  }

  Future<void> _loadHistory() async {
    setState(() => _loadingHistory = true);
    try {
      final res =
          await ref.read(apiClientProvider).get(ApiEndpoints.paymentHistory);
      final list = (res['payments'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _history = list
              .map((e) => PaymentRecord.fromJson(e as Map<String, dynamic>))
              .toList();
          _loadingHistory = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingHistory = false);
    }
  }

  Future<void> _payForTrip(PaymentMethod method) async {
    final tripId = widget.tripId;
    if (tripId == null) {
      ref.read(bookingFlowProvider.notifier).selectPaymentMethod(method);
      Navigator.of(context).pop();
      return;
    }

    setState(() {
      _processing = true;
      _paymentFailed = false;
      _statusMessage = null;
    });

    try {
      final api = ref.read(apiClientProvider);
      final order = await api.post(
        ApiEndpoints.createPayment,
        data: {'tripId': tripId, 'method': method.apiValue},
      );

      if (method == PaymentMethod.cash) {
        setState(() {
          _processing = false;
          _statusMessage =
              'Cash payment selected. Receipt: ${order['receiptNumber']}';
        });
        await _loadHistory();
        return;
      }

      _pendingPaymentId = order['paymentId'] as String;
      _pendingOrderId = order['providerOrderId'] as String;
      final provider = order['provider'] as String? ?? 'sandbox';

      if (provider == 'razorpay' &&
          AppConfig.razorpayKeyId.isNotEmpty &&
          !AppConfig.razorpayKeyId.contains('your_key')) {
        _razorpay?.open({
          'key': order['gatewayKeyId'] ?? AppConfig.razorpayKeyId,
          'amount': order['amountPaise'],
          'name': 'RIDS Mobility',
          'order_id': _pendingOrderId,
          'description': 'RIDS Ride Payment',
          'currency': 'INR',
        });
      } else {
        // Explicit Sandbox Payment Sheet (never fakes verification — sends signed payload to backend /payments/verify)
        await _openSandboxCheckoutSheet(
          amount: (order['amount'] as num).toDouble(),
          orderId: _pendingOrderId!,
          paymentId: _pendingPaymentId!,
        );
      }
    } on AppException catch (e) {
      setState(() {
        _processing = false;
        _paymentFailed = true;
        _statusMessage = e.message;
      });
    }
  }

  Future<void> _openSandboxCheckoutSheet({
    required double amount,
    required String orderId,
    required String paymentId,
  }) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: RidsColors.charcoal,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Razorpay Sandbox Checkout',
              style: TextStyle(
                color: RidsColors.white,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'Order: $orderId\nAmount: ${RidsFormatters.inr(amount, decimals: true)}',
              style: const TextStyle(color: RidsColors.silver, fontSize: 13),
            ),
            const SizedBox(height: 20),
            RidsPrimaryButton(
              label: 'Simulate Authorized Payment',
              onPressed: () => Navigator.pop(ctx, 'success'),
            ),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: () => Navigator.pop(ctx, 'fail'),
              child: const Text(
                'Simulate Payment Failure',
                style: TextStyle(color: RidsColors.danger),
              ),
            ),
          ],
        ),
      ),
    );

    final api = ref.read(apiClientProvider);
    if (action == 'success') {
      final providerPayId = 'pay_sandbox_${DateTime.now().millisecondsSinceEpoch}';
      final sigRes = await api.post(
        ApiEndpoints.sandboxSign,
        data: {'orderId': orderId, 'paymentId': providerPayId},
      );
      final verified = await api.post(
        ApiEndpoints.verifyPayment,
        data: {
          'paymentId': paymentId,
          'providerOrderId': orderId,
          'providerPaymentId': providerPayId,
          'signature': sigRes['signature'],
        },
      );
      if (mounted) {
        setState(() {
          _processing = false;
          _paymentFailed = false;
          _statusMessage =
              'Payment Verified! Receipt ${verified['receiptNumber']}';
        });
        await _loadHistory();
      }
    } else {
      await api.post(
        ApiEndpoints.verifyPayment,
        data: {
          'paymentId': paymentId,
          'providerOrderId': orderId,
          'simulateFailure': true,
          'failureReason': 'Cancelled in sandbox checkout',
        },
      );
      if (mounted) {
        setState(() {
          _processing = false;
          _paymentFailed = true;
          _statusMessage = 'Payment failed. Please retry or choose Cash.';
        });
        await _loadHistory();
      }
    }
  }

  Future<void> _handleRazorpaySuccess(PaymentSuccessResponse res) async {
    if (_pendingPaymentId == null || _pendingOrderId == null) return;
    try {
      final verified = await ref.read(apiClientProvider).post(
        ApiEndpoints.verifyPayment,
        data: {
          'paymentId': _pendingPaymentId,
          'providerOrderId': _pendingOrderId,
          'providerPaymentId': res.paymentId,
          'signature': res.signature,
        },
      );
      if (mounted) {
        setState(() {
          _processing = false;
          _paymentFailed = false;
          _statusMessage =
              'Payment Verified! Receipt ${verified['receiptNumber']}';
        });
        _loadHistory();
      }
    } on AppException catch (e) {
      if (mounted) {
        setState(() {
          _processing = false;
          _paymentFailed = true;
          _statusMessage = e.message;
        });
      }
    }
  }

  Future<void> _handleRazorpayError(PaymentFailureResponse res) async {
    if (_pendingPaymentId != null && _pendingOrderId != null) {
      try {
        await ref.read(apiClientProvider).post(
          ApiEndpoints.verifyPayment,
          data: {
            'paymentId': _pendingPaymentId,
            'providerOrderId': _pendingOrderId,
            'simulateFailure': true,
            'failureReason': res.message ?? 'Gateway error',
          },
        );
      } catch (_) {}
    }
    if (mounted) {
      setState(() {
        _processing = false;
        _paymentFailed = true;
        _statusMessage = res.message ?? 'Payment failed. Please retry.';
      });
      _loadHistory();
    }
  }

  Future<void> _viewReceipt(String paymentId) async {
    try {
      final rcpt = await ref
          .read(apiClientProvider)
          .get(ApiEndpoints.paymentReceipt(paymentId));
      if (!mounted) return;
      final fare = rcpt['fareBreakdown'] as Map<String, dynamic>;
      showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: RidsColors.charcoal,
          title: Text('Receipt ${rcpt['receiptNumber'] ?? ''}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Booking: ${rcpt['bookingCode']}'),
              Text('Vehicle: ${rcpt['vehicleCategory']}'),
              const Divider(),
              Text('Base Fare: ${RidsFormatters.inr(fare['baseFare'])}'),
              Text('Distance: ${RidsFormatters.inr(fare['distanceFare'])}'),
              Text('Time: ${RidsFormatters.inr(fare['timeFare'])}'),
              Text('Taxes: ${RidsFormatters.inr(fare['taxes'])}'),
              Text('Discount: -${RidsFormatters.inr(fare['discountAmount'])}'),
              const Divider(),
              Text(
                'Total Paid: ${RidsFormatters.inr(fare['totalPaid'])}',
                style: const TextStyle(
                  color: RidsColors.neonGreen,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    } catch (_) {}
  }

  @override
  void dispose() {
    _razorpay?.clear();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final selectedMethod = ref.watch(bookingFlowProvider).paymentMethod;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Payment Methods')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_statusMessage != null)
            Container(
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _paymentFailed
                    ? RidsColors.danger.withValues(alpha: 0.15)
                    : RidsColors.neonGreenSoft,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: _paymentFailed
                      ? RidsColors.danger
                      : RidsColors.neonGreen,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    _paymentFailed ? Icons.error_outline : Icons.check_circle,
                    color: _paymentFailed
                        ? RidsColors.danger
                        : RidsColors.neonGreen,
                  ),
                  const SizedBox(width: 10),
                  Expanded(child: Text(_statusMessage!)),
                  if (_paymentFailed && widget.tripId != null)
                    TextButton(
                      onPressed: () => _payForTrip(selectedMethod),
                      child: const Text('Retry'),
                    ),
                ],
              ),
            ),
          const Text(
            'CHOOSE PAYMENT OPTION',
            style: TextStyle(
              color: RidsColors.silverMuted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          for (final method in PaymentMethod.values)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              decoration: RidsTheme.luxuryCardDecoration(
                highlighted: selectedMethod == method,
                radius: 16,
              ),
              child: ListTile(
                leading: Icon(
                  method == PaymentMethod.upi
                      ? Icons.qr_code_2_rounded
                      : method == PaymentMethod.cash
                          ? Icons.payments_outlined
                          : method == PaymentMethod.card
                              ? Icons.credit_card_rounded
                              : Icons.account_balance_rounded,
                  color: RidsColors.neonGreen,
                ),
                title: Text(
                  method.label,
                  style: const TextStyle(
                    color: RidsColors.white,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                subtitle: Text(
                  method == PaymentMethod.upi
                      ? 'GPay, PhonePe, Paytm, BHIM UPI'
                      : method == PaymentMethod.cash
                          ? 'Pay cash directly to driver after ride'
                          : 'Verified via Razorpay Gateway',
                  style: const TextStyle(
                    color: RidsColors.silverMuted,
                    fontSize: 12,
                  ),
                ),
                trailing: _processing
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        selectedMethod == method
                            ? Icons.check_circle
                            : Icons.chevron_right,
                        color: selectedMethod == method
                            ? RidsColors.neonGreen
                            : RidsColors.silver,
                      ),
                onTap: _processing ? null : () => _payForTrip(method),
              ),
            ),
          const SizedBox(height: 20),
          const Text(
            'PAYMENT HISTORY & RECEIPTS',
            style: TextStyle(
              color: RidsColors.silverMuted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          if (_loadingHistory)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(20),
                child: CircularProgressIndicator(color: RidsColors.neonGreen),
              ),
            )
          else if (_history.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 16),
              child: Text(
                'No payment transactions yet.',
                style: TextStyle(color: RidsColors.silverMuted),
              ),
            )
          else
            for (final p in _history)
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: RidsTheme.luxuryCardDecoration(radius: 14),
                child: ListTile(
                  title: Text(
                    '${p.bookingCode ?? 'RIDS Ride'} • ${RidsFormatters.inr(p.amount)}',
                    style: const TextStyle(
                      color: RidsColors.white,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  subtitle: Text(
                    '${p.method} • ${p.status}${p.refundStatus != null ? ' (Refund: ${p.refundStatus})' : ''}',
                    style: TextStyle(
                      color: p.status == 'FAILED'
                          ? RidsColors.danger
                          : RidsColors.silverMuted,
                      fontSize: 12,
                    ),
                  ),
                  trailing: p.receiptNumber != null
                      ? TextButton(
                          onPressed: () => _viewReceipt(p.id),
                          child: const Text('Receipt'),
                        )
                      : null,
                ),
              ),
        ],
      ),
    );
  }
}
