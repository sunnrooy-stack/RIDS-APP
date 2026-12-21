import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class BookingConfirmationScreen extends ConsumerStatefulWidget {
  const BookingConfirmationScreen({super.key});

  @override
  ConsumerState<BookingConfirmationScreen> createState() =>
      _BookingConfirmationScreenState();
}

class _BookingConfirmationScreenState
    extends ConsumerState<BookingConfirmationScreen> {
  final _couponController = TextEditingController();

  @override
  void dispose() {
    _couponController.dispose();
    super.dispose();
  }

  Future<void> _applyCoupon() async {
    final code = _couponController.text.trim();
    if (code.isEmpty) return;
    final ok = await ref.read(bookingFlowProvider.notifier).applyCoupon(code);
    if (!mounted) return;
    if (ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Coupon ${code.toUpperCase()} applied!')),
      );
    } else {
      final err = ref.read(bookingFlowProvider).error;
      if (err != null) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      }
    }
  }

  Future<void> _bookRide() async {
    final trip =
        await ref.read(bookingFlowProvider.notifier).confirmAndCreateTrip();
    if (!mounted) return;
    if (trip != null) {
      context.go('/finding-driver/${trip.id}');
    } else {
      final err = ref.read(bookingFlowProvider).error;
      if (err != null) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final booking = ref.watch(bookingFlowProvider);
    final est = booking.selectedEstimate;

    if (est == null) {
      return Scaffold(
        backgroundColor: RidsColors.pureBlack,
        appBar: AppBar(title: const Text('Fare Details')),
        body: const Center(child: Text('No vehicle selected')),
      );
    }

    final fare = est.fareBreakdown;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Booking Confirmation')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: Row(
                children: [
                  RidsVehicleBadge(
                    category: est.vehicleCategory,
                    selected: true,
                    size: 56,
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          est.serviceName,
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          '${RidsFormatters.distance(est.distanceKm)} • ${RidsFormatters.duration(est.durationMin)}',
                          style: const TextStyle(
                            color: RidsColors.silver,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Text(
                    RidsFormatters.inr(fare.finalEstimatedFare),
                    style: const TextStyle(
                      color: RidsColors.neonGreen,
                      fontSize: 22,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'ROUTE DETAILS',
                    style: TextStyle(
                      color: RidsColors.silverMuted,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 12),
                  _RouteRow(
                    icon: Icons.radio_button_checked,
                    color: RidsColors.neonGreen,
                    title: 'Pickup',
                    address: booking.pickup?.address ?? '',
                  ),
                  const Divider(height: 20),
                  _RouteRow(
                    icon: Icons.location_on_rounded,
                    color: RidsColors.white,
                    title: 'Drop',
                    address: booking.drop?.address ?? '',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'FARE BREAKDOWN',
                    style: TextStyle(
                      color: RidsColors.silverMuted,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 12),
                  _FareRow('Base Fare', RidsFormatters.inr(fare.baseFare, decimals: true)),
                  _FareRow(
                    'Distance Charge (${RidsFormatters.distance(est.distanceKm)})',
                    RidsFormatters.inr(fare.distanceFare, decimals: true),
                  ),
                  _FareRow(
                    'Time Charge (${RidsFormatters.duration(est.durationMin)})',
                    RidsFormatters.inr(fare.timeFare, decimals: true),
                  ),
                  _FareRow(
                    'Taxes & GST (5%)',
                    RidsFormatters.inr(fare.taxes, decimals: true),
                  ),
                  if (fare.discountAmount > 0)
                    _FareRow(
                      'Promo Discount (${booking.couponCode ?? ''})',
                      '-${RidsFormatters.inr(fare.discountAmount, decimals: true)}',
                      valueColor: RidsColors.neonGreen,
                    ),
                  const Divider(height: 20),
                  _FareRow(
                    'Final Estimated Fare',
                    RidsFormatters.inr(fare.finalEstimatedFare),
                    isBold: true,
                    valueColor: RidsColors.neonGreen,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _couponController,
                      textCapitalization: TextCapitalization.characters,
                      decoration: const InputDecoration(
                        hintText: 'Enter coupon (e.g. RIDS50)',
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      minimumSize: const Size(88, 48),
                    ),
                    onPressed: booking.isLoading ? null : _applyCoupon,
                    child: const Text('Apply'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: ListTile(
                leading: const Icon(
                  Icons.account_balance_wallet_outlined,
                  color: RidsColors.neonGreen,
                ),
                title: const Text(
                  'Payment Method',
                  style: TextStyle(color: RidsColors.silverMuted, fontSize: 12),
                ),
                subtitle: Text(
                  booking.paymentMethod.label,
                  style: const TextStyle(
                    color: RidsColors.white,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                trailing: const Icon(Icons.chevron_right, color: RidsColors.silver),
                onTap: () => context.push('/payments'),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                flex: 1,
                child: OutlinedButton(
                  onPressed: () => context.pop(),
                  child: const Text('Back'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                flex: 2,
                child: RidsPrimaryButton(
                  label: 'BOOK RIDE',
                  isLoading: booking.isLoading,
                  onPressed: _bookRide,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RouteRow extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String address;

  const _RouteRow({
    required this.icon,
    required this.color,
    required this.title,
    required this.address,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: color, size: 18),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  color: RidsColors.silverMuted,
                  fontSize: 11,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                address,
                style: const TextStyle(color: RidsColors.white, fontSize: 13),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _FareRow extends StatelessWidget {
  final String label;
  final String value;
  final bool isBold;
  final Color valueColor;

  const _FareRow(
    this.label,
    this.value, {
    this.isBold = false,
    this.valueColor = RidsColors.white,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              color: isBold ? RidsColors.white : RidsColors.silver,
              fontWeight: isBold ? FontWeight.w800 : FontWeight.w400,
              fontSize: isBold ? 15 : 13,
            ),
          ),
          Text(
            value,
            style: TextStyle(
              color: valueColor,
              fontWeight: isBold ? FontWeight.w800 : FontWeight.w600,
              fontSize: isBold ? 17 : 13,
            ),
          ),
        ],
      ),
    );
  }
}
