import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class FindingDriverScreen extends ConsumerStatefulWidget {
  final String tripId;

  const FindingDriverScreen({super.key, required this.tripId});

  @override
  ConsumerState<FindingDriverScreen> createState() =>
      _FindingDriverScreenState();
}

class _FindingDriverScreenState extends ConsumerState<FindingDriverScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulseController;
  StreamSubscription<Map<String, dynamic>>? _assignedSub;
  StreamSubscription<Map<String, dynamic>>? _statusSub;
  Timer? _pollTimer;
  Timer? _waitNoticeTimer;
  bool _longWaitNotice = false;
  bool _navigated = false;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat();

    final socket = ref.read(socketServiceProvider);
    socket.connect().then((_) => socket.subscribeToTrip(widget.tripId));

    _assignedSub = socket.driverAssignedStream.listen(_handleTripPayload);
    _statusSub = socket.tripStatusStream.listen(_handleTripPayload);

    _pollTimer = Timer.periodic(const Duration(seconds: 5), (_) async {
      final trip =
          await ref.read(bookingFlowProvider.notifier).refreshTrip(widget.tripId);
      if (trip != null) _checkTripTransition(trip);
    });

    _waitNoticeTimer = Timer(const Duration(seconds: 25), () {
      if (mounted) setState(() => _longWaitNotice = true);
    });
  }

  void _handleTripPayload(Map<String, dynamic> data) {
    if (data['id'] != widget.tripId) return;
    ref.read(bookingFlowProvider.notifier).updateTripFromSocket(data);
    final trip = TripModel.fromJson(data);
    _checkTripTransition(trip);
  }

  void _checkTripTransition(TripModel trip) {
    if (_navigated || !mounted) return;
    if (trip.status == TripStatus.tripCancelled) {
      _navigated = true;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Booking cancelled')),
      );
      context.go('/home');
      return;
    }
    if (trip.status != TripStatus.searchingForDriver && trip.driver != null) {
      _navigated = true;
      context.go('/tracking/${trip.id}');
    }
  }

  Future<void> _cancelBooking() async {
    final ok = await ref
        .read(bookingFlowProvider.notifier)
        .cancelActiveTrip(reason: 'Cancelled while searching for driver');
    if (ok && mounted) {
      ref.read(bookingFlowProvider.notifier).resetFlow();
      context.go('/home');
    }
  }

  @override
  void dispose() {
    _pulseController.dispose();
    _assignedSub?.cancel();
    _statusSub?.cancel();
    _pollTimer?.cancel();
    _waitNoticeTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final booking = ref.watch(bookingFlowProvider);
    final trip = booking.activeTrip;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(
        title: Text(trip?.bookingCode ?? 'Searching Driver'),
        automaticallyImplyLeading: false,
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(),
              AnimatedBuilder(
                animation: _pulseController,
                builder: (context, child) {
                  return Stack(
                    alignment: Alignment.center,
                    children: [
                      for (final offset in [0.0, 0.35, 0.7])
                        Transform.scale(
                          scale: 0.7 +
                              ((_pulseController.value + offset) % 1.0) * 1.1,
                          child: Container(
                            width: 150,
                            height: 150,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: RidsColors.neonGreen.withValues(
                                  alpha: (1 -
                                          ((_pulseController.value + offset) %
                                              1.0)) *
                                      0.55,
                                ),
                                width: 2,
                              ),
                            ),
                          ),
                        ),
                      child!,
                    ],
                  );
                },
                child: const RidsLogo(size: 84, showGlow: true),
              ),
              const SizedBox(height: 36),
              const Text(
                'Finding your RIDS driver...',
                style: TextStyle(
                  color: RidsColors.white,
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                _longWaitNotice
                    ? 'No driver has accepted yet. We are still broadcasting your request to nearby RIDS drivers.'
                    : 'Connecting with verified nearby drivers in real time',
                textAlign: TextAlign.center,
                style: const TextStyle(color: RidsColors.silver, fontSize: 13),
              ),
              const SizedBox(height: 28),
              if (trip != null)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: RidsTheme.luxuryCardDecoration(radius: 18),
                  child: Column(
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            trip.vehicleCategory.label,
                            style: const TextStyle(
                              color: RidsColors.neonGreen,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          Text(
                            RidsFormatters.inr(
                              trip.fareBreakdown.finalEstimatedFare,
                            ),
                            style: const TextStyle(
                              color: RidsColors.white,
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                      const Divider(height: 20),
                      Row(
                        children: [
                          const Icon(
                            Icons.circle,
                            size: 9,
                            color: RidsColors.neonGreen,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              trip.pickup.address,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: RidsColors.silver,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          const Icon(
                            Icons.square,
                            size: 9,
                            color: RidsColors.white,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              trip.drop.address,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: RidsColors.white,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              const Spacer(),
              OutlinedButton.icon(
                onPressed: booking.isLoading ? null : _cancelBooking,
                icon: const Icon(Icons.close, color: RidsColors.danger),
                label: const Text(
                  'Cancel Booking',
                  style: TextStyle(color: RidsColors.danger),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
