import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/location/location_service.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/services/captain_remote_config_service.dart';
import '../../../shared/widgets/captain_logo.dart';

class CaptainDashboardScreen extends ConsumerStatefulWidget {
  const CaptainDashboardScreen({super.key});

  @override
  ConsumerState<CaptainDashboardScreen> createState() =>
      _CaptainDashboardScreenState();
}

class _CaptainDashboardScreenState
    extends ConsumerState<CaptainDashboardScreen> with WidgetsBindingObserver {
  GoogleMapController? _mapCtrl;
  String? _darkMapStyle;
  LatLng _myLatLng = const LatLng(12.9716, 77.5946);
  String _serviceArea = 'Detecting service area...';
  double _todayEarnings = 0;
  int _todayRides = 0;
  double _weeklyEarnings = 0;
  double _monthlyEarnings = 0;
  int _unreadNotifications = 0;

  StreamSubscription<Position>? _gpsSub;
  StreamSubscription<Map<String, dynamic>>? _dispatchSub;
  StreamSubscription<Map<String, dynamic>>? _autoSub;
  StreamSubscription<CaptainSocketState>? _connSub;
  Timer? _pollTimer;
  String? _lastPromptedRequestId;
  bool _trackingActiveRideMode = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadMapStyle();
    _initDashboard();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.read(captainRemoteConfigProvider.notifier).refresh();
      _refreshMetricsAndRequests();
      final isOnline = ref.read(captainAuthProvider).profile?.isOnline == true;
      if (isOnline) {
        ref.read(captainSocketProvider).connect();
        _startLocationTracking();
      } else {
        _stopLocationTracking();
      }
    }
  }

  Future<void> _loadMapStyle() async {
    try {
      _darkMapStyle = await rootBundle.loadString('assets/map_style_dark.json');
      if (mounted) setState(() {});
    } catch (_) {}
  }

  Future<void> _initDashboard() async {
    await ref.read(captainAuthProvider.notifier).refreshProfile();
    await _refreshMetricsAndRequests();
    await _locateDriver();

    final socket = ref.read(captainSocketProvider);
    await socket.connect();

    _connSub = socket.connectionStream.listen((connState) {
      if (connState == CaptainSocketState.connected &&
          ref.read(captainAuthProvider).profile?.isOnline == true) {
        _refreshMetricsAndRequests();
        _startLocationTracking();
      }
    });

    _dispatchSub = socket.dispatchStream.listen((_) async {
      await ref.read(captainDispatchProvider.notifier).refreshRequests();
      _maybeShowIncomingRequest();
    });

    _autoSub = socket.autoAssignedStream.listen((data) async {
      await ref.read(captainDispatchProvider.notifier).refreshRequests();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Smart Auto-Accept assigned a new RIDS ride!'),
          ),
        );
        context.push('/active-ride');
      }
    });

    _pollTimer = Timer.periodic(const Duration(seconds: 10), (_) async {
      await _refreshMetricsAndRequests();
      _maybeShowIncomingRequest();
    });
  }

  Future<void> _locateDriver() async {
    final loc = ref.read(captainLocationServiceProvider);
    final pos = await loc.getCurrentPosition();
    if (pos != null && mounted) {
      final area = await loc.reverseGeocode(pos.latitude, pos.longitude);
      if (!mounted) return;
      setState(() {
        _myLatLng = LatLng(pos.latitude, pos.longitude);
        _serviceArea = area;
      });
      _mapCtrl?.animateCamera(CameraUpdate.newLatLngZoom(_myLatLng, 14.5));
      if (ref.read(captainAuthProvider).profile?.isOnline == true) {
        _startLocationTracking();
      }
    }
  }

  void _startLocationTracking() {
    final activeRide = ref.read(captainDispatchProvider).activeRide != null;
    if (_gpsSub != null && _trackingActiveRideMode == activeRide) {
      return;
    }
    _gpsSub?.cancel();
    _trackingActiveRideMode = activeRide;
    final cfg = ref.read(captainRemoteConfigProvider);
    final intervalSec =
        activeRide ? cfg.activeRideIntervalSec : cfg.idleIntervalSec;

    _gpsSub = ref
        .read(captainLocationServiceProvider)
        .positionStream(
          activeRide: activeRide,
          intervalSeconds: intervalSec,
          minDistanceMeters: cfg.minDistanceMeters,
        )
        .listen(
      (pos) {
        if (mounted) {
          setState(() => _myLatLng = LatLng(pos.latitude, pos.longitude));
        }
        ref.read(captainDispatchProvider.notifier).sendLocationPing(pos);
      },
      onError: (_) {
        // Stream error (e.g. GPS toggled off): stop stream gracefully; gate handles resume.
        _stopLocationTracking();
      },
    );
  }

  void _stopLocationTracking() {
    _gpsSub?.cancel();
    _gpsSub = null;
  }

  Future<void> _refreshMetricsAndRequests() async {
    try {
      final api = ref.read(captainApiClientProvider);
      final earn = await api.get(CaptainEndpoints.earnings);
      final notif = await api.get(CaptainEndpoints.notifications);
      await ref.read(captainDispatchProvider.notifier).refreshRequests();
      if (mounted) {
        final isOnline = ref.read(captainAuthProvider).profile?.isOnline == true;
        if (isOnline) {
          final hasActiveRide = ref.read(captainDispatchProvider).activeRide != null;
          if (_gpsSub == null || _trackingActiveRideMode != hasActiveRide) {
            _startLocationTracking();
          }
        } else if (_gpsSub != null) {
          _stopLocationTracking();
        }
        setState(() {
          _todayEarnings = (earn['todayEarnings'] as num? ?? 0).toDouble();
          _todayRides = (earn['todayRides'] as num? ?? 0).toInt();
          _weeklyEarnings = (earn['weeklyEarnings'] as num? ?? 0).toDouble();
          _monthlyEarnings = (earn['monthlyEarnings'] as num? ?? 0).toDouble();
          _unreadNotifications = (notif['unreadCount'] as num? ?? 0).toInt();
        });
      }
    } catch (_) {}
  }

  void _maybeShowIncomingRequest() {
    if (!mounted) return;
    final dispatch = ref.read(captainDispatchProvider);
    final profile = ref.read(captainAuthProvider).profile;
    if (profile?.isOnline != true || dispatch.activeRide != null) return;
    if (dispatch.newRequests.isNotEmpty) {
      final first = dispatch.newRequests.first;
      if (_lastPromptedRequestId != first.id) {
        _lastPromptedRequestId = first.id;
        context.push('/incoming-request/${first.id}');
      }
    }
  }

  Future<void> _toggleOnline(bool value) async {
    final loc = ref.read(captainLocationServiceProvider);
    if (value) {
      final perm = await loc.checkAndRequestPermission();
      if (perm != CaptainGpsStatus.granted) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('GPS permission is required to go ONLINE'),
            ),
          );
        }
        return;
      }
      final pos = await loc.getCurrentPosition();
      final ok = await ref.read(captainAuthProvider.notifier).toggleOnline(
            true,
            lat: pos?.latitude ?? _myLatLng.latitude,
            lng: pos?.longitude ?? _myLatLng.longitude,
            serviceArea: _serviceArea,
          );
      if (ok) {
        _startLocationTracking();
        await _refreshMetricsAndRequests();
      } else if (mounted) {
        final err = ref.read(captainAuthProvider).error;
        if (err != null) {
          ScaffoldMessenger.of(context)
              .showSnackBar(SnackBar(content: Text(err)));
        }
      }
    } else {
      _stopLocationTracking();
      await ref.read(captainAuthProvider.notifier).toggleOnline(false);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _stopLocationTracking();
    _connSub?.cancel();
    _dispatchSub?.cancel();
    _autoSub?.cancel();
    _pollTimer?.cancel();
    _mapCtrl?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(captainAuthProvider);
    final dispatch = ref.watch(captainDispatchProvider);
    final profile = auth.profile;
    final isOnline = profile?.isOnline == true;

    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Top Header
          Row(
            children: [
              const CaptainLogo(size: 42, showGlow: true),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      profile?.fullName ?? 'RIDS Captain',
                      style: const TextStyle(
                        color: CaptainColors.white,
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                    Row(
                      children: [
                        const Icon(
                          Icons.star_rounded,
                          color: CaptainColors.gold,
                          size: 15,
                        ),
                        const SizedBox(width: 3),
                        Text(
                          '${(profile?.rating ?? 5.0).toStringAsFixed(1)} • ${profile?.vehicleCategory.label ?? ''}',
                          style: const TextStyle(
                            color: CaptainColors.silver,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: () => context.push('/safety'),
                icon: const Icon(Icons.shield_outlined, color: CaptainColors.danger),
              ),
              IconButton(
                onPressed: () async {
                  await context.push('/notifications');
                  _refreshMetricsAndRequests();
                },
                icon: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    const Icon(
                      Icons.notifications_none_rounded,
                      color: CaptainColors.white,
                    ),
                    if (_unreadNotifications > 0)
                      Positioned(
                        right: -3,
                        top: -3,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(
                            color: CaptainColors.neonGreen,
                            shape: BoxShape.circle,
                          ),
                          child: Text(
                            '$_unreadNotifications',
                            style: const TextStyle(
                              color: CaptainColors.pureBlack,
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Verification Warning Banner if not Approved
          if (profile != null &&
              profile.verificationStatus != VerificationStatus.approved)
            GestureDetector(
              onTap: () => context.push('/verification'),
              child: Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: CaptainColors.goldSoft,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: CaptainColors.gold),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.verified_outlined, color: CaptainColors.gold),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Account status: ${profile.verificationStatus.label}. Tap to verify documents before going online.',
                        style: const TextStyle(
                          color: CaptainColors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    const Icon(Icons.chevron_right, color: CaptainColors.gold),
                  ],
                ),
              ),
            ),

          // ONLINE / OFFLINE Control Card
          Container(
            padding: const EdgeInsets.all(16),
            decoration: CaptainTheme.cardDecoration(
              highlighted: isOnline,
              radius: 20,
            ),
            child: Row(
              children: [
                Container(
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: isOnline
                        ? CaptainColors.neonGreen
                        : CaptainColors.silverMuted,
                    boxShadow: isOnline
                        ? CaptainTheme.glow(CaptainColors.neonGreen, blur: 10)
                        : null,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        isOnline ? 'YOU ARE ONLINE' : 'YOU ARE OFFLINE',
                        style: TextStyle(
                          color: isOnline
                              ? CaptainColors.neonGreen
                              : CaptainColors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.8,
                        ),
                      ),
                      Text(
                        isOnline
                            ? 'Service area: $_serviceArea'
                            : 'Tap switch to go online & receive RIDS rides',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: CaptainColors.silverMuted,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
                Switch(
                  value: isOnline,
                  activeColor: CaptainColors.pureBlack,
                  activeTrackColor: CaptainColors.neonGreen,
                  onChanged: auth.isLoading ? null : _toggleOnline,
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),

          // Active Ride Banner if a ride is in progress
          if (dispatch.activeRide != null)
            GestureDetector(
              onTap: () => context.push('/active-ride'),
              child: Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(16),
                decoration: CaptainTheme.cardDecoration(
                  goldAccent: true,
                  radius: 18,
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.navigation_rounded,
                      color: CaptainColors.gold,
                      size: 28,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'ACTIVE RIDE • ${dispatch.activeRide!.bookingCode}',
                            style: const TextStyle(
                              color: CaptainColors.gold,
                              fontWeight: FontWeight.w900,
                              fontSize: 12,
                            ),
                          ),
                          Text(
                            '${dispatch.activeRide!.customerName} • ${dispatch.activeRide!.status}',
                            style: const TextStyle(
                              color: CaptainColors.white,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.arrow_forward_ios, size: 16),
                  ],
                ),
              ),
            ),

          // Live Map Card
          ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: Container(
              height: 210,
              decoration: CaptainTheme.cardDecoration(radius: 20),
              child: GoogleMap(
                initialCameraPosition: CameraPosition(
                  target: _myLatLng,
                  zoom: 14.2,
                ),
                style: _darkMapStyle,
                myLocationEnabled: true,
                zoomControlsEnabled: false,
                markers: {
                  Marker(
                    markerId: const MarkerId('captain_pos'),
                    position: _myLatLng,
                    icon: BitmapDescriptor.defaultMarkerWithHue(
                      BitmapDescriptor.hueGreen,
                    ),
                  ),
                },
                onMapCreated: (c) => _mapCtrl = c,
              ),
            ),
          ),
          const SizedBox(height: 14),

          // Earnings Summary Grid
          Row(
            children: [
              Expanded(
                child: _StatCard(
                  title: "Today's Earnings",
                  value: CaptainFormatters.inr(_todayEarnings),
                  subtitle: '$_todayRides completed rides',
                  accent: CaptainColors.neonGreen,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _StatCard(
                  title: 'Weekly / Monthly',
                  value: CaptainFormatters.inr(_weeklyEarnings),
                  subtitle: 'Month: ${CaptainFormatters.inr(_monthlyEarnings)}',
                  accent: CaptainColors.gold,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Smart Auto-Accept Card
          Container(
            decoration: CaptainTheme.cardDecoration(
              highlighted: profile?.autoAcceptPrefs.enabled == true,
              radius: 18,
            ),
            child: ListTile(
              leading: Icon(
                Icons.bolt_rounded,
                color: profile?.autoAcceptPrefs.enabled == true
                    ? CaptainColors.neonGreen
                    : CaptainColors.gold,
                size: 28,
              ),
              title: const Text(
                'Smart Auto-Accept (RIDS Only)',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
              ),
              subtitle: Text(
                profile?.autoAcceptPrefs.enabled == true
                    ? 'Active • Min fare ${CaptainFormatters.inr(profile!.autoAcceptPrefs.minFare)}'
                    : 'OFF by default — tap to configure filters',
                style: const TextStyle(
                  color: CaptainColors.silverMuted,
                  fontSize: 12,
                ),
              ),
              trailing: const Icon(Icons.tune_rounded, color: CaptainColors.gold),
              onTap: () async {
                await context.push('/auto-accept');
                ref.read(captainAuthProvider.notifier).refreshProfile();
              },
            ),
          ),
          const SizedBox(height: 12),

          // Incoming Requests Quick Pill
          if (dispatch.newRequests.isNotEmpty)
            CaptainPrimaryButton(
              label:
                  'View ${dispatch.newRequests.length} Incoming Ride Request(s)',
              color: CaptainColors.gold,
              icon: Icons.notifications_active_rounded,
              onPressed: () => context
                  .push('/incoming-request/${dispatch.newRequests.first.id}'),
            ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String title;
  final String value;
  final String subtitle;
  final Color accent;

  const _StatCard({
    required this.title,
    required this.value,
    required this.subtitle,
    required this.accent,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: CaptainTheme.cardDecoration(radius: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              color: CaptainColors.silverMuted,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: TextStyle(
              color: accent,
              fontSize: 22,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: const TextStyle(
              color: CaptainColors.silver,
              fontSize: 11,
            ),
          ),
        ],
      ),
    );
  }
}
