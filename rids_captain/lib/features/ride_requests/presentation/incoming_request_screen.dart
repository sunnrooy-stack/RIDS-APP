import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class IncomingRequestScreen extends ConsumerStatefulWidget {
  final String tripId;

  const IncomingRequestScreen({super.key, required this.tripId});

  @override
  ConsumerState<IncomingRequestScreen> createState() =>
      _IncomingRequestScreenState();
}

class _IncomingRequestScreenState extends ConsumerState<IncomingRequestScreen> {
  int _secondsLeft = 25;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    HapticFeedback.heavyImpact();
    SystemSound.play(SystemSoundType.alert);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_secondsLeft <= 1) {
        t.cancel();
        context.pop();
      } else {
        setState(() => _secondsLeft--);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dispatch = ref.watch(captainDispatchProvider);
    final RideRequestModel? req = dispatch.newRequests
        .where((r) => r.id == widget.tripId)
        .firstOrNull;

    if (req == null) {
      return Scaffold(
        backgroundColor: CaptainColors.pureBlack,
        appBar: AppBar(title: const Text('Ride Request')),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Ride request is no longer available',
                style: TextStyle(color: CaptainColors.silver),
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () => context.pop(),
                child: const Text('Back to Dashboard'),
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 6,
                    ),
                    decoration: CaptainTheme.cardDecoration(
                      goldAccent: true,
                      radius: 20,
                    ),
                    child: Text(
                      '${req.vehicleCategory.label.toUpperCase()} • ${req.bookingCode}',
                      style: const TextStyle(
                        color: CaptainColors.gold,
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: CaptainColors.neonGreenSoft,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: CaptainColors.neonGreen),
                    ),
                    child: Text(
                      '${_secondsLeft}s',
                      style: const TextStyle(
                        color: CaptainColors.neonGreen,
                        fontWeight: FontWeight.w900,
                        fontSize: 16,
                      ),
                    ),
                  ),
                ],
              ),
              const Spacer(),
              Text(
                CaptainFormatters.inr(req.estimatedFare),
                style: const TextStyle(
                  color: CaptainColors.neonGreen,
                  fontSize: 48,
                  fontWeight: FontWeight.w900,
                ),
              ),
              Text(
                '${CaptainFormatters.distance(req.distanceKm)} trip • ${req.durationMin} min • ${req.paymentMethod}',
                style: const TextStyle(
                  color: CaptainColors.silver,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 24),
              Container(
                padding: const EdgeInsets.all(18),
                decoration: CaptainTheme.cardDecoration(
                  highlighted: true,
                  radius: 20,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          req.customerName,
                          style: const TextStyle(
                            color: CaptainColors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        Row(
                          children: [
                            const Icon(
                              Icons.star_rounded,
                              color: CaptainColors.gold,
                              size: 16,
                            ),
                            Text(
                              req.customerRating.toStringAsFixed(1),
                              style: const TextStyle(
                                color: CaptainColors.gold,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if (req.pickupDistanceKm != null)
                      Text(
                        'Pickup is ${CaptainFormatters.distance(req.pickupDistanceKm!)} away',
                        style: const TextStyle(
                          color: CaptainColors.neonGreen,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    const Divider(height: 22),
                    _LocRow(
                      icon: Icons.radio_button_checked,
                      color: CaptainColors.neonGreen,
                      label: 'PICKUP',
                      address: req.pickup.address,
                    ),
                    const SizedBox(height: 14),
                    _LocRow(
                      icon: Icons.location_on_rounded,
                      color: CaptainColors.gold,
                      label: 'DROP',
                      address: req.drop.address,
                    ),
                  ],
                ),
              ),
              const Spacer(),
              CaptainPrimaryButton(
                label: 'ACCEPT RIDE',
                color: CaptainColors.neonGreen,
                isLoading: dispatch.isLoading,
                onPressed: () async {
                  _timer?.cancel();
                  final ok = await ref
                      .read(captainDispatchProvider.notifier)
                      .acceptRide(req.id);
                  if (!context.mounted) return;
                  if (ok) {
                    context.go('/active-ride');
                  } else {
                    final err = ref.read(captainDispatchProvider).error;
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text(err ?? 'Already assigned')),
                    );
                    context.pop();
                  }
                },
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () async {
                  _timer?.cancel();
                  await ref
                      .read(captainDispatchProvider.notifier)
                      .rejectRide(req.id);
                  if (context.mounted) context.pop();
                },
                child: const Text(
                  'REJECT RIDE',
                  style: TextStyle(color: CaptainColors.danger),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LocRow extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final String address;

  const _LocRow({
    required this.icon,
    required this.color,
    required this.label,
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
                label,
                style: const TextStyle(
                  color: CaptainColors.silverMuted,
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                ),
              ),
              Text(
                address,
                style: const TextStyle(color: CaptainColors.white, fontSize: 14),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
