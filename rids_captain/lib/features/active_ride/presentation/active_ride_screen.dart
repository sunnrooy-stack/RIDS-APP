import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class ActiveRideScreen extends ConsumerStatefulWidget {
  const ActiveRideScreen({super.key});

  @override
  ConsumerState<ActiveRideScreen> createState() => _ActiveRideScreenState();
}

class _ActiveRideScreenState extends ConsumerState<ActiveRideScreen> {
  String? _darkMapStyle;
  List<LatLng> _routePoints = [];
  final List<Map<String, dynamic>> _chatMsgs = [];
  StreamSubscription<Map<String, dynamic>>? _chatSub;
  StreamSubscription<Map<String, dynamic>>? _statusSub;

  @override
  void initState() {
    super.initState();
    _loadMapStyle();
    _initRide();
  }

  Future<void> _loadMapStyle() async {
    try {
      _darkMapStyle = await rootBundle.loadString('assets/map_style_dark.json');
      if (mounted) setState(() {});
    } catch (_) {}
  }

  Future<void> _initRide() async {
    await ref.read(captainDispatchProvider.notifier).refreshRequests();
    final ride = ref.read(captainDispatchProvider).activeRide;
    if (ride != null) {
      final pts = await ref
          .read(captainLocationServiceProvider)
          .getRoutePolyline(
            ride.pickup.lat,
            ride.pickup.lng,
            ride.drop.lat,
            ride.drop.lng,
          );
      if (mounted) {
        setState(() {
          _routePoints = pts.map((p) => LatLng(p[0], p[1])).toList();
        });
      }
      final socket = ref.read(captainSocketProvider);
      socket.subscribeToTrip(ride.id);
      _chatSub = socket.chatStream.listen((m) {
        if (m['tripId'] == ride.id && mounted) {
          setState(() => _chatMsgs.add(m));
        }
      });
      _statusSub = socket.tripStatusStream.listen((data) {
        if (data['id'] == ride.id) {
          ref.read(captainDispatchProvider.notifier).refreshRequests();
        }
      });
    }
  }

  Future<void> _openGoogleMaps(double lat, double lng) async {
    final uri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1&destination=$lat,$lng&travelmode=driving',
    );
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  Future<void> _startWithOtpDialog(RideRequestModel ride) async {
    final otpCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaptainColors.charcoal,
        title: const Text('Verify Passenger Pickup OTP'),
        content: TextField(
          controller: otpCtrl,
          keyboardType: TextInputType.number,
          maxLength: 4,
          decoration: const InputDecoration(
            labelText: '4-Digit Trip Start OTP',
            hintText: 'Ask passenger for RIDS OTP',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Start Trip'),
          ),
        ],
      ),
    );

    if (ok == true && otpCtrl.text.trim().length == 4) {
      final res = await ref
          .read(captainDispatchProvider.notifier)
          .transitionTrip(
            CaptainEndpoints.tripStart(ride.id),
            data: {'startOtp': otpCtrl.text.trim()},
          );
      if (!res && mounted) {
        final err = ref.read(captainDispatchProvider).error;
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(err ?? 'Invalid OTP')));
      }
    }
  }

  void _openChat(RideRequestModel ride) {
    final ctrl = TextEditingController();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: CaptainColors.charcoal,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 16,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
        ),
        child: SizedBox(
          height: 320,
          child: Column(
            children: [
              Text(
                'Chat with ${ride.customerName}',
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
              const Divider(),
              Expanded(
                child: ListView.builder(
                  itemCount: _chatMsgs.length,
                  itemBuilder: (_, i) {
                    final m = _chatMsgs[i];
                    final isDriver = m['senderRole'] == 'DRIVER';
                    return Align(
                      alignment: isDriver
                          ? Alignment.centerRight
                          : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.symmetric(vertical: 4),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: isDriver
                              ? CaptainColors.neonGreen
                              : CaptainColors.elevated,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          m['message'] as String? ?? '',
                          style: TextStyle(
                            color: isDriver
                                ? CaptainColors.pureBlack
                                : CaptainColors.white,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: ctrl,
                      decoration: const InputDecoration(hintText: 'Message...'),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.send, color: CaptainColors.neonGreen),
                    onPressed: () {
                      if (ctrl.text.trim().isEmpty) return;
                      ref
                          .read(captainSocketProvider)
                          .sendChatMessage(ride.id, ctrl.text.trim());
                      ctrl.clear();
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _chatSub?.cancel();
    _statusSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dispatch = ref.watch(captainDispatchProvider);
    final ride = dispatch.activeRide;

    if (ride == null) {
      return Scaffold(
        backgroundColor: CaptainColors.pureBlack,
        appBar: AppBar(title: const Text('Active Ride')),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('No active ride right now'),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => context.go('/home'),
                child: const Text('Return to Dashboard'),
              ),
            ],
          ),
        ),
      );
    }

    final isBeforeStart = ride.status == 'DRIVER_ASSIGNED' ||
        ride.status == 'DRIVER_ARRIVING' ||
        ride.status == 'DRIVER_REACHED_PICKUP';

    final navTarget = isBeforeStart ? ride.pickup : ride.drop;

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(
        title: Text('${ride.bookingCode} • ${ride.status}'),
        actions: [
          IconButton(
            icon: const Icon(Icons.shield_outlined, color: CaptainColors.danger),
            onPressed: () => context.push('/safety?tripId=${ride.id}'),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: GoogleMap(
              initialCameraPosition: CameraPosition(
                target: LatLng(navTarget.lat, navTarget.lng),
                zoom: 14.5,
              ),
              style: _darkMapStyle,
              myLocationEnabled: true,
              markers: {
                Marker(
                  markerId: const MarkerId('pickup'),
                  position: LatLng(ride.pickup.lat, ride.pickup.lng),
                  icon: BitmapDescriptor.defaultMarkerWithHue(
                    BitmapDescriptor.hueGreen,
                  ),
                ),
                Marker(
                  markerId: const MarkerId('drop'),
                  position: LatLng(ride.drop.lat, ride.drop.lng),
                  icon: BitmapDescriptor.defaultMarkerWithHue(
                    BitmapDescriptor.hueYellow,
                  ),
                ),
              },
              polylines: {
                if (_routePoints.isNotEmpty)
                  Polyline(
                    polylineId: const PolylineId('nav_route'),
                    points: _routePoints,
                    color: CaptainColors.neonGreen,
                    width: 4,
                  ),
              },
            ),
          ),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: const BoxDecoration(
              color: CaptainColors.charcoal,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              border: Border(top: BorderSide(color: CaptainColors.border)),
            ),
            child: SafeArea(
              top: false,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            ride.customerName,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          Text(
                            '${CaptainFormatters.distance(ride.distanceKm)} • ${ride.paymentMethod}',
                            style: const TextStyle(
                              color: CaptainColors.silverMuted,
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                      Text(
                        CaptainFormatters.inr(ride.estimatedFare),
                        style: const TextStyle(
                          color: CaptainColors.neonGreen,
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${isBeforeStart ? "Pickup" : "Destination"}: ${navTarget.address}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: CaptainColors.silver, fontSize: 13),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () =>
                              _openGoogleMaps(navTarget.lat, navTarget.lng),
                          icon: const Icon(
                            Icons.navigation_rounded,
                            color: CaptainColors.gold,
                          ),
                          label: const Text('Navigate'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      if (ride.customerPhone != null)
                        IconButton(
                          onPressed: () => launchUrl(
                            Uri(scheme: 'tel', path: ride.customerPhone),
                          ),
                          icon: const Icon(
                            Icons.call,
                            color: CaptainColors.neonGreen,
                          ),
                        ),
                      IconButton(
                        onPressed: () => _openChat(ride),
                        icon: const Icon(
                          Icons.chat_bubble_outline,
                          color: CaptainColors.white,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (ride.status == 'DRIVER_ASSIGNED')
                    CaptainPrimaryButton(
                      label: 'HEADING TO PICKUP',
                      isLoading: dispatch.isLoading,
                      onPressed: () => ref
                          .read(captainDispatchProvider.notifier)
                          .transitionTrip(CaptainEndpoints.tripArriving(ride.id)),
                    )
                  else if (ride.status == 'DRIVER_ARRIVING')
                    CaptainPrimaryButton(
                      label: 'ARRIVED AT PICKUP',
                      color: CaptainColors.gold,
                      isLoading: dispatch.isLoading,
                      onPressed: () => ref
                          .read(captainDispatchProvider.notifier)
                          .transitionTrip(CaptainEndpoints.tripArrived(ride.id)),
                    )
                  else if (ride.status == 'DRIVER_REACHED_PICKUP')
                    CaptainPrimaryButton(
                      label: 'VERIFY OTP & START TRIP',
                      isLoading: dispatch.isLoading,
                      onPressed: () => _startWithOtpDialog(ride),
                    )
                  else if (ride.status == 'TRIP_STARTED' ||
                      ride.status == 'TRIP_IN_PROGRESS')
                    CaptainPrimaryButton(
                      label: 'COMPLETE TRIP',
                      color: CaptainColors.gold,
                      isLoading: dispatch.isLoading,
                      onPressed: () async {
                        final ok = await ref
                            .read(captainDispatchProvider.notifier)
                            .transitionTrip(
                              CaptainEndpoints.tripComplete(ride.id),
                            );
                        if (ok && context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                'Trip completed! ${CaptainFormatters.inr(ride.estimatedFare)} added to earnings.',
                              ),
                            ),
                          );
                          context.go('/home');
                        }
                      },
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
