import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';

class LiveTrackingScreen extends ConsumerStatefulWidget {
  final String tripId;

  const LiveTrackingScreen({super.key, required this.tripId});

  @override
  ConsumerState<LiveTrackingScreen> createState() => _LiveTrackingScreenState();
}

class _LiveTrackingScreenState extends ConsumerState<LiveTrackingScreen> {
  GoogleMapController? _mapController;
  String? _darkMapStyle;
  LatLng? _driverLatLng;
  int? _liveEtaMinutes;
  List<LatLng> _routePoints = [];
  List<TripMessage> _messages = [];
  StreamSubscription<Map<String, dynamic>>? _statusSub;
  StreamSubscription<Map<String, dynamic>>? _locSub;
  StreamSubscription<Map<String, dynamic>>? _chatSub;
  StreamSubscription<SocketConnectionState>? _connSub;
  SocketConnectionState _socketState = SocketConnectionState.connecting;
  Timer? _syncTimer;

  @override
  void initState() {
    super.initState();
    _loadMapStyle();
    _initTracking();
  }

  Future<void> _loadMapStyle() async {
    try {
      _darkMapStyle = await rootBundle.loadString('assets/map_style_dark.json');
      if (mounted) setState(() {});
    } catch (_) {}
  }

  Future<void> _initTracking() async {
    final trip =
        await ref.read(bookingFlowProvider.notifier).refreshTrip(widget.tripId);
    if (trip != null && mounted) {
      setState(() {
        _messages = List.of(trip.messages);
        _liveEtaMinutes = trip.etaMinutes;
        if (trip.driver?.currentLat != null &&
            trip.driver?.currentLng != null) {
          _driverLatLng = LatLng(
            trip.driver!.currentLat!,
            trip.driver!.currentLng!,
          );
        }
      });
      final coords = await ref
          .read(locationServiceProvider)
          .getRoutePolylinePoints(
            trip.pickup.lat,
            trip.pickup.lng,
            trip.drop.lat,
            trip.drop.lng,
          );
      if (mounted) {
        setState(() {
          _routePoints = coords.map((p) => LatLng(p[0], p[1])).toList();
        });
      }
      _handleCompletionOrCancel(trip);
    }

    final socket = ref.read(socketServiceProvider);
    await socket.connect();
    socket.subscribeToTrip(widget.tripId);
    if (mounted) {
      setState(() => _socketState = socket.currentState);
    }

    _connSub = socket.connectionStream.listen((state) {
      if (mounted) setState(() => _socketState = state);
    });

    _statusSub = socket.tripStatusStream.listen((data) {
      if (data['id'] != widget.tripId) return;
      ref.read(bookingFlowProvider.notifier).updateTripFromSocket(data);
      final updated = TripModel.fromJson(data);
      if (mounted) {
        setState(() => _liveEtaMinutes = updated.etaMinutes);
        _handleCompletionOrCancel(updated);
      }
    });

    _locSub = socket.driverLocationStream.listen((data) {
      final lat = (data['lat'] as num?)?.toDouble();
      final lng = (data['lng'] as num?)?.toDouble();
      if (lat != null && lng != null && mounted) {
        final next = LatLng(lat, lng);
        setState(() {
          _driverLatLng = next;
          if (data['etaMinutes'] != null) {
            _liveEtaMinutes = (data['etaMinutes'] as num).toInt();
          }
        });
        _mapController?.animateCamera(CameraUpdate.newLatLng(next));
      }
    });

    _chatSub = socket.chatMessageStream.listen((data) {
      if (data['tripId'] != widget.tripId) return;
      if (mounted) {
        setState(() {
          _messages = [..._messages, TripMessage.fromJson(data)];
        });
      }
    });

    _syncTimer = Timer.periodic(const Duration(seconds: 12), (_) async {
      final t =
          await ref.read(bookingFlowProvider.notifier).refreshTrip(widget.tripId);
      if (t != null && mounted) _handleCompletionOrCancel(t);
    });
  }

  void _handleCompletionOrCancel(TripModel trip) {
    if (trip.status == TripStatus.tripCompleted) {
      if (!trip.hasRating) {
        context.go('/rate/${trip.id}');
      }
    } else if (trip.status == TripStatus.tripCancelled) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This trip has been cancelled')),
      );
      context.go('/home');
    }
  }

  Future<void> _callDriver(String phone) async {
    final uri = Uri(scheme: 'tel', path: phone);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    }
  }

  void _shareTrip(TripModel trip) {
    final driverText = trip.driver != null
        ? 'Driver: ${trip.driver!.fullName} (${trip.driver!.vehicleModel}, ${trip.driver!.registrationNumber})'
        : 'Driver assignment pending';
    Share.share(
      'Track my RIDS ride (${trip.bookingCode}):\n'
      'From: ${trip.pickup.address}\nTo: ${trip.drop.address}\n'
      '$driverText\nLive Share Token: ${trip.shareToken}',
    );
  }

  void _openChatModal(TripModel trip) {
    final msgController = TextEditingController();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: RidsColors.charcoal,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 16,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
        ),
        child: SizedBox(
          height: 360,
          child: Column(
            children: [
              Text(
                'Chat with ${trip.driver?.fullName ?? 'Driver'}',
                style: const TextStyle(
                  color: RidsColors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const Divider(),
              Expanded(
                child: _messages.isEmpty
                    ? const Center(
                        child: Text(
                          'Send a message to coordinate pickup',
                          style: TextStyle(color: RidsColors.silverMuted),
                        ),
                      )
                    : ListView.builder(
                        itemCount: _messages.length,
                        itemBuilder: (_, i) {
                          final m = _messages[i];
                          final isMe = m.senderRole == 'CUSTOMER';
                          return Align(
                            alignment: isMe
                                ? Alignment.centerRight
                                : Alignment.centerLeft,
                            child: Container(
                              margin: const EdgeInsets.symmetric(vertical: 4),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: isMe
                                    ? RidsColors.neonGreen
                                    : RidsColors.elevated,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                m.message,
                                style: TextStyle(
                                  color: isMe
                                      ? RidsColors.pureBlack
                                      : RidsColors.white,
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
                      controller: msgController,
                      decoration: const InputDecoration(
                        hintText: 'Type message...',
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    icon: const Icon(
                      Icons.send_rounded,
                      color: RidsColors.neonGreen,
                    ),
                    onPressed: () {
                      final txt = msgController.text.trim();
                      if (txt.isEmpty) return;
                      ref
                          .read(socketServiceProvider)
                          .sendChatMessage(trip.id, txt);
                      msgController.clear();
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
    _statusSub?.cancel();
    _locSub?.cancel();
    _chatSub?.cancel();
    _connSub?.cancel();
    _syncTimer?.cancel();
    _mapController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final trip = ref.watch(bookingFlowProvider).activeTrip;
    if (trip == null) {
      return const Scaffold(
        backgroundColor: RidsColors.pureBlack,
        body: Center(
          child: CircularProgressIndicator(color: RidsColors.neonGreen),
        ),
      );
    }

    final pickupLatLng = LatLng(trip.pickup.lat, trip.pickup.lng);
    final dropLatLng = LatLng(trip.drop.lat, trip.drop.lng);

    final markers = <Marker>{
      Marker(
        markerId: const MarkerId('pickup'),
        position: pickupLatLng,
        infoWindow: const InfoWindow(title: 'Pickup'),
        icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen),
      ),
      Marker(
        markerId: const MarkerId('drop'),
        position: dropLatLng,
        infoWindow: const InfoWindow(title: 'Drop'),
        icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueRose),
      ),
      if (_driverLatLng != null)
        Marker(
          markerId: const MarkerId('driver_live'),
          position: _driverLatLng!,
          infoWindow: InfoWindow(title: trip.driver?.fullName ?? 'RIDS Driver'),
          icon: BitmapDescriptor.defaultMarkerWithHue(
            BitmapDescriptor.hueAzure,
          ),
        ),
    };

    final polylines = <Polyline>{
      if (_routePoints.isNotEmpty)
        Polyline(
          polylineId: const PolylineId('route'),
          points: _routePoints,
          color: RidsColors.neonGreen,
          width: 4,
        ),
    };

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: Stack(
        children: [
          Positioned.fill(
            child: GoogleMap(
              initialCameraPosition: CameraPosition(
                target: _driverLatLng ?? pickupLatLng,
                zoom: 14.5,
              ),
              style: _darkMapStyle,
              markers: markers,
              polylines: polylines,
              zoomControlsEnabled: false,
              onMapCreated: (c) => _mapController = c,
            ),
          ),

          // Top Status & Connection Banner
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 12,
                      ),
                      decoration: RidsTheme.luxuryCardDecoration(
                        highlighted: true,
                        radius: 16,
                      ),
                      child: Row(
                        children: [
                          IconButton(
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(),
                            icon: const Icon(
                              Icons.arrow_back,
                              color: RidsColors.white,
                            ),
                            onPressed: () => context.go('/home'),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  trip.status.displayLabel,
                                  style: const TextStyle(
                                    color: RidsColors.neonGreen,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 15,
                                  ),
                                ),
                                Text(
                                  _liveEtaMinutes != null
                                      ? 'ETA ~$_liveEtaMinutes min • ${trip.bookingCode}'
                                      : trip.bookingCode,
                                  style: const TextStyle(
                                    color: RidsColors.silver,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (trip.status == TripStatus.driverAssigned ||
                              trip.status == TripStatus.driverArriving ||
                              trip.status == TripStatus.driverReachedPickup)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: RidsColors.neonGreen,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                'OTP ${trip.startOtp}',
                                style: const TextStyle(
                                  color: RidsColors.pureBlack,
                                  fontWeight: FontWeight.w900,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (_socketState != SocketConnectionState.connected)
                      Container(
                        margin: const EdgeInsets.only(top: 8),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: RidsColors.warning.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: RidsColors.warning),
                        ),
                        child: const Row(
                          children: [
                            Icon(
                              Icons.sync_problem,
                              size: 15,
                              color: RidsColors.warning,
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Live tracking reconnecting — syncing via RIDS backend',
                                style: TextStyle(
                                  color: RidsColors.white,
                                  fontSize: 11,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),

          // Bottom Driver Details & Trip Actions Sheet
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
              decoration: const BoxDecoration(
                color: RidsColors.pureBlack,
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                border: Border(
                  top: BorderSide(color: RidsColors.borderSilver),
                ),
              ),
              child: SafeArea(
                top: false,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (trip.driver != null)
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: RidsTheme.luxuryCardDecoration(radius: 16),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundColor: RidsColors.elevated,
                              child: Text(
                                trip.driver!.fullName.isNotEmpty
                                    ? trip.driver!.fullName[0]
                                    : 'D',
                                style: const TextStyle(
                                  color: RidsColors.neonGreen,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Flexible(
                                        child: Text(
                                          trip.driver!.fullName,
                                          style: const TextStyle(
                                            color: RidsColors.white,
                                            fontSize: 16,
                                            fontWeight: FontWeight.w800,
                                          ),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      const Icon(
                                        Icons.star_rounded,
                                        color: RidsColors.neonGreen,
                                        size: 16,
                                      ),
                                      Text(
                                        trip.driver!.rating.toStringAsFixed(1),
                                        style: const TextStyle(
                                          color: RidsColors.white,
                                          fontWeight: FontWeight.w700,
                                          fontSize: 13,
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '${trip.driver!.vehicleModel} • ${trip.driver!.vehicleColor}',
                                    style: const TextStyle(
                                      color: RidsColors.silver,
                                      fontSize: 12,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    trip.driver!.registrationNumber,
                                    style: const TextStyle(
                                      color: RidsColors.neonGreen,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 1.1,
                                      fontSize: 13,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Text(
                              RidsFormatters.inr(
                                trip.fareBreakdown.finalEstimatedFare,
                              ),
                              style: const TextStyle(
                                color: RidsColors.white,
                                fontSize: 18,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        if (trip.driver != null) ...[
                          Expanded(
                            child: _ActionChip(
                              icon: Icons.call_rounded,
                              label: 'Call',
                              onTap: () => _callDriver(trip.driver!.phone),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _ActionChip(
                              icon: Icons.chat_bubble_outline_rounded,
                              label: 'Chat',
                              onTap: () => _openChatModal(trip),
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        Expanded(
                          child: _ActionChip(
                            icon: Icons.share_location_rounded,
                            label: 'Share',
                            onTap: () => _shareTrip(trip),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _ActionChip(
                            icon: Icons.shield_outlined,
                            label: 'Safety',
                            color: RidsColors.danger,
                            onTap: () =>
                                context.push('/safety?tripId=${trip.id}'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () =>
                                context.push('/payments?tripId=${trip.id}'),
                            child: Text('Pay (${trip.paymentMethod.label})'),
                          ),
                        ),
                        if (trip.status.canCancel) ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () async {
                                final router = GoRouter.of(context);
                                final ok = await ref
                                    .read(bookingFlowProvider.notifier)
                                    .cancelActiveTrip();
                                if (ok && mounted) {
                                  ref
                                      .read(bookingFlowProvider.notifier)
                                      .resetFlow();
                                  router.go('/home');
                                }
                              },
                              child: const Text(
                                'Cancel Ride',
                                style: TextStyle(color: RidsColors.danger),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ActionChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color color;

  const _ActionChip({
    required this.icon,
    required this.label,
    required this.onTap,
    this.color = RidsColors.neonGreen,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: RidsTheme.luxuryCardDecoration(radius: 12),
        child: Column(
          children: [
            Icon(icon, color: color, size: 19),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                color: RidsColors.white,
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
