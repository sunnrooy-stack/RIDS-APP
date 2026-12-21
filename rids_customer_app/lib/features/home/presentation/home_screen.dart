import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/location/location_service.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  GoogleMapController? _mapController;
  String? _darkMapStyle;
  LatLng _currentLatLng = const LatLng(12.9716, 77.5946);
  String _currentAddress = 'Detecting current location...';
  GpsPermissionStatus? _gpsStatus;
  List<NearbyDriver> _nearbyDrivers = [];
  int _unreadNotifications = 0;
  Timer? _nearbyTimer;

  @override
  void initState() {
    super.initState();
    _loadMapStyle();
    _initLocation();
    _loadNotificationsCount();
    _nearbyTimer = Timer.periodic(
      const Duration(seconds: 15),
      (_) => _fetchNearbyDrivers(),
    );
  }

  Future<void> _loadMapStyle() async {
    try {
      _darkMapStyle = await rootBundle.loadString('assets/map_style_dark.json');
      if (mounted) setState(() {});
    } catch (_) {}
  }

  Future<void> _initLocation() async {
    final locService = ref.read(locationServiceProvider);
    final status = await locService.checkAndRequestPermission();
    if (!mounted) return;
    setState(() => _gpsStatus = status);

    if (status == GpsPermissionStatus.granted) {
      final pos = await locService.getCurrentPosition();
      if (pos != null && mounted) {
        final latLng = LatLng(pos.latitude, pos.longitude);
        final address = await locService.reverseGeocode(
          pos.latitude,
          pos.longitude,
        );
        if (!mounted) return;
        setState(() {
          _currentLatLng = latLng;
          _currentAddress = address;
        });
        ref.read(bookingFlowProvider.notifier).setPickup(
              GeoPoint(
                address: address,
                lat: pos.latitude,
                lng: pos.longitude,
              ),
            );
        _mapController?.animateCamera(CameraUpdate.newLatLngZoom(latLng, 15));
        _fetchNearbyDrivers();
      }
    } else {
      setState(() {
        _currentAddress = 'Tap to select pickup location';
      });
    }
  }

  Future<void> _fetchNearbyDrivers() async {
    try {
      final res = await ref.read(apiClientProvider).get(
        ApiEndpoints.nearbyDrivers,
        queryParameters: {
          'lat': _currentLatLng.latitude,
          'lng': _currentLatLng.longitude,
          'radiusKm': 5,
        },
      );
      final list = (res['drivers'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _nearbyDrivers = list
              .map((e) => NearbyDriver.fromJson(e as Map<String, dynamic>))
              .toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _loadNotificationsCount() async {
    try {
      final res =
          await ref.read(apiClientProvider).get(ApiEndpoints.notifications);
      if (mounted) {
        setState(() {
          _unreadNotifications = (res['unreadCount'] as num? ?? 0).toInt();
        });
      }
    } catch (_) {}
  }

  Set<Marker> _buildMarkers() {
    final markers = <Marker>{
      Marker(
        markerId: const MarkerId('current_user'),
        position: _currentLatLng,
        infoWindow: const InfoWindow(title: 'Your Pickup Location'),
        icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen),
      ),
    };

    for (final d in _nearbyDrivers) {
      markers.add(
        Marker(
          markerId: MarkerId('drv_${d.id}'),
          position: LatLng(d.lat, d.lng),
          rotation: d.heading,
          infoWindow: InfoWindow(
            title: 'RIDS ${d.vehicleCategory.label}',
            snippet: '${d.etaMinutes} min away',
          ),
          icon: BitmapDescriptor.defaultMarkerWithHue(
            BitmapDescriptor.hueAzure,
          ),
        ),
      );
    }
    return markers;
  }

  @override
  void dispose() {
    _nearbyTimer?.cancel();
    _mapController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authStateProvider);
    final booking = ref.watch(bookingFlowProvider);
    final savedPlacesAsync = ref.watch(savedPlacesProvider);
    final lang = ref.watch(languageProvider);
    final firstName =
        (auth.user?.fullName ?? 'Rider').trim().split(' ').first;

    final savedPlaces = savedPlacesAsync.valueOrNull ?? [];
    final homePlace = savedPlaces.where((p) => p.placeType == 'HOME').firstOrNull;
    final workPlace = savedPlaces.where((p) => p.placeType == 'WORK').firstOrNull;
    final recentPlaces =
        savedPlaces.where((p) => p.placeType == 'RECENT').take(3).toList();

    return Stack(
      children: [
        // Full-screen Dark Google Map
        Positioned.fill(
          child: GoogleMap(
            initialCameraPosition: CameraPosition(
              target: _currentLatLng,
              zoom: 14.5,
            ),
            style: _darkMapStyle,
            myLocationEnabled: _gpsStatus == GpsPermissionStatus.granted,
            myLocationButtonEnabled: false,
            zoomControlsEnabled: false,
            markers: _buildMarkers(),
            onMapCreated: (c) => _mapController = c,
          ),
        ),

        // Top Header Overlay
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          child: Container(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  RidsColors.pureBlack.withValues(alpha: 0.94),
                  RidsColors.pureBlack.withValues(alpha: 0.0),
                ],
              ),
            ),
            child: SafeArea(
              bottom: false,
              child: Row(
                children: [
                  const RidsLogo(size: 40, showGlow: true),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${RidsStrings.t(lang, 'hello')}, $firstName',
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                        Text(
                          _nearbyDrivers.isEmpty
                              ? 'RIDS Ready'
                              : '${_nearbyDrivers.length} RIDS drivers nearby',
                          style: const TextStyle(
                            color: RidsColors.neonGreen,
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () async {
                      await context.push('/notifications');
                      _loadNotificationsCount();
                    },
                    icon: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(9),
                          decoration: RidsTheme.luxuryCardDecoration(radius: 12),
                          child: const Icon(
                            Icons.notifications_none_rounded,
                            color: RidsColors.white,
                            size: 20,
                          ),
                        ),
                        if (_unreadNotifications > 0)
                          Positioned(
                            right: -2,
                            top: -2,
                            child: Container(
                              padding: const EdgeInsets.all(4),
                              decoration: const BoxDecoration(
                                color: RidsColors.neonGreen,
                                shape: BoxShape.circle,
                              ),
                              child: Text(
                                '$_unreadNotifications',
                                style: const TextStyle(
                                  color: RidsColors.pureBlack,
                                  fontSize: 9,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 4),
                  GestureDetector(
                    onTap: () => context.push('/safety'),
                    child: Container(
                      padding: const EdgeInsets.all(9),
                      decoration: BoxDecoration(
                        color: RidsColors.danger.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: RidsColors.danger.withValues(alpha: 0.6),
                        ),
                      ),
                      child: const Icon(
                        Icons.shield_outlined,
                        color: RidsColors.danger,
                        size: 20,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),

        // Map Zoom & Recenter Controls
        Positioned(
          right: 16,
          bottom: 310,
          child: Column(
            children: [
              _MapControlButton(
                icon: Icons.add,
                onTap: () =>
                    _mapController?.animateCamera(CameraUpdate.zoomIn()),
              ),
              const SizedBox(height: 8),
              _MapControlButton(
                icon: Icons.remove,
                onTap: () =>
                    _mapController?.animateCamera(CameraUpdate.zoomOut()),
              ),
              const SizedBox(height: 8),
              _MapControlButton(
                icon: Icons.my_location_rounded,
                accent: RidsColors.neonGreen,
                onTap: _initLocation,
              ),
            ],
          ),
        ),

        // GPS Rationale Banner if permission denied
        if (_gpsStatus != null && _gpsStatus != GpsPermissionStatus.granted)
          Positioned(
            top: 100,
            left: 16,
            right: 16,
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: RidsTheme.luxuryCardDecoration(radius: 14),
              child: Row(
                children: [
                  const Icon(Icons.gps_off, color: RidsColors.warning, size: 20),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      'Enable GPS location so RIDS can detect your pickup point accurately.',
                      style: TextStyle(color: RidsColors.silver, fontSize: 12),
                    ),
                  ),
                  TextButton(
                    onPressed: _initLocation,
                    child: const Text(
                      'Enable',
                      style: TextStyle(color: RidsColors.neonGreen),
                    ),
                  ),
                ],
              ),
            ),
          ),

        // Bottom Booking Panel
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Container(
            padding: const EdgeInsets.fromLTRB(18, 16, 18, 18),
            decoration: const BoxDecoration(
              color: RidsColors.pureBlack,
              borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
              border: Border(
                top: BorderSide(color: RidsColors.borderSilver, width: 1.2),
              ),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 38,
                    height: 4,
                    decoration: BoxDecoration(
                      color: RidsColors.borderSilver,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  RidsStrings.t(lang, 'whereAreYouGoing'),
                  style: const TextStyle(
                    color: RidsColors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                GestureDetector(
                  onTap: () => context.push('/locations'),
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: RidsTheme.luxuryCardDecoration(
                      highlighted: true,
                      radius: 16,
                    ),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.radio_button_checked,
                              color: RidsColors.neonGreen,
                              size: 16,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                booking.pickup?.address ?? _currentAddress,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: RidsColors.silver,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 18),
                        Row(
                          children: [
                            const Icon(
                              Icons.location_on_rounded,
                              color: RidsColors.white,
                              size: 18,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                booking.drop?.address ??
                                    RidsStrings.t(lang, 'chooseDestination'),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: booking.drop != null
                                      ? RidsColors.white
                                      : RidsColors.silverMuted,
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            const Icon(
                              Icons.search_rounded,
                              color: RidsColors.neonGreen,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _QuickDestinationChip(
                        icon: Icons.home_rounded,
                        label: RidsStrings.t(lang, 'home'),
                        subtitle: homePlace?.address,
                        onTap: () {
                          if (homePlace != null) {
                            ref
                                .read(bookingFlowProvider.notifier)
                                .setDrop(homePlace.toGeoPoint());
                            context.push('/vehicles');
                          } else {
                            context.push('/locations?saveType=HOME');
                          }
                        },
                      ),
                      const SizedBox(width: 8),
                      _QuickDestinationChip(
                        icon: Icons.work_rounded,
                        label: RidsStrings.t(lang, 'work'),
                        subtitle: workPlace?.address,
                        onTap: () {
                          if (workPlace != null) {
                            ref
                                .read(bookingFlowProvider.notifier)
                                .setDrop(workPlace.toGeoPoint());
                            context.push('/vehicles');
                          } else {
                            context.push('/locations?saveType=WORK');
                          }
                        },
                      ),
                      for (final recent in recentPlaces) ...[
                        const SizedBox(width: 8),
                        _QuickDestinationChip(
                          icon: Icons.history_rounded,
                          label: recent.label,
                          onTap: () {
                            ref
                                .read(bookingFlowProvider.notifier)
                                .setDrop(recent.toGeoPoint());
                            context.push('/vehicles');
                          },
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _MapControlButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final Color accent;

  const _MapControlButton({
    required this.icon,
    required this.onTap,
    this.accent = RidsColors.white,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 42,
        height: 42,
        decoration: RidsTheme.luxuryCardDecoration(radius: 12),
        child: Icon(icon, color: accent, size: 20),
      ),
    );
  }
}

class _QuickDestinationChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? subtitle;
  final VoidCallback onTap;

  const _QuickDestinationChip({
    required this.icon,
    required this.label,
    this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: RidsTheme.luxuryCardDecoration(radius: 14),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: RidsColors.neonGreen, size: 17),
            const SizedBox(width: 7),
            Text(
              label,
              style: const TextStyle(
                color: RidsColors.white,
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
