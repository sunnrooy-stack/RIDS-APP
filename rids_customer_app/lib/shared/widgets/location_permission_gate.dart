import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/theme/rids_theme.dart';
import '../services/remote_config_service.dart';

enum _GateStatus {
  checking,
  promptInitial,
  denied,
  deniedForever,
  serviceDisabled,
  granted,
}

class LocationPermissionGate extends ConsumerStatefulWidget {
  final Widget child;

  const LocationPermissionGate({super.key, required this.child});

  @override
  ConsumerState<LocationPermissionGate> createState() =>
      _LocationPermissionGateState();
}

class _LocationPermissionGateState extends ConsumerState<LocationPermissionGate>
    with WidgetsBindingObserver {
  _GateStatus _status = _GateStatus.checking;
  bool _hasRequestedOnce = false;
  bool _requestInFlight = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkStatusSilently();
    // Kick off remote config sync on launch.
    Future.microtask(() => ref.read(remoteConfigProvider.notifier).refresh());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Automatically recheck permission/GPS and refresh online config on resume.
      _checkStatusSilently();
      ref.read(remoteConfigProvider.notifier).refresh();
    }
  }

  Future<void> _checkStatusSilently() async {
    try {
      final perm = await Geolocator.checkPermission();
      if (!mounted) return;

      if (perm == LocationPermission.deniedForever) {
        setState(() => _status = _GateStatus.deniedForever);
        return;
      }

      if (perm == LocationPermission.denied ||
          perm == LocationPermission.unableToDetermine) {
        setState(
          () => _status = _hasRequestedOnce
              ? _GateStatus.denied
              : _GateStatus.promptInitial,
        );
        return;
      }

      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!mounted) return;

      if (!serviceEnabled) {
        setState(() => _status = _GateStatus.serviceDisabled);
        return;
      }

      setState(() => _status = _GateStatus.granted);
      // Warm up current location without blocking navigation.
      Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 8),
        ),
      ).catchError((_) => Position(
            longitude: 0,
            latitude: 0,
            timestamp: DateTime.now(),
            accuracy: 0,
            altitude: 0,
            altitudeAccuracy: 0,
            heading: 0,
            headingAccuracy: 0,
            speed: 0,
            speedAccuracy: 0,
          ));
    } catch (_) {
      if (mounted) {
        setState(() => _status = _GateStatus.denied);
      }
    }
  }

  Future<void> _requestLocationPermission() async {
    if (_requestInFlight) return;
    _requestInFlight = true;
    _hasRequestedOnce = true;
    try {
      final perm = await Geolocator.requestPermission();
      if (!mounted) return;

      if (perm == LocationPermission.deniedForever) {
        setState(() => _status = _GateStatus.deniedForever);
        return;
      }
      if (perm == LocationPermission.denied ||
          perm == LocationPermission.unableToDetermine) {
        setState(() => _status = _GateStatus.denied);
        return;
      }

      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!mounted) return;
      if (!serviceEnabled) {
        setState(() => _status = _GateStatus.serviceDisabled);
        return;
      }

      setState(() => _status = _GateStatus.granted);
    } finally {
      _requestInFlight = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_status == _GateStatus.granted) {
      return widget.child;
    }

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: _status == _GateStatus.checking
                ? const Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircularProgressIndicator(color: RidsColors.neonGreen),
                      SizedBox(height: 16),
                      Text(
                        'Checking location access...',
                        style: TextStyle(color: RidsColors.silver),
                      ),
                    ],
                  )
                : _buildGateCard(),
          ),
        ),
      ),
    );
  }

  Widget _buildGateCard() {
    if (_status == _GateStatus.serviceDisabled) {
      return Container(
        constraints: const BoxConstraints(maxWidth: 420),
        padding: const EdgeInsets.all(24),
        decoration: RidsTheme.luxuryCardDecoration(highlighted: true, radius: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _iconBadge(Icons.location_off_rounded, RidsColors.warning),
            const SizedBox(height: 20),
            const Text(
              'Location Services Are Disabled',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: RidsColors.white,
                fontSize: 21,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            const Text(
              'Please enable your device location to use this application.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: RidsColors.silver,
                fontSize: 14,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () async {
                  await Geolocator.openLocationSettings();
                },
                icon: const Icon(Icons.gps_fixed_rounded),
                label: const Text('Enable Location'),
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: _checkStatusSilently,
                child: const Text('Retry'),
              ),
            ),
          ],
        ),
      );
    }

    final isForever = _status == _GateStatus.deniedForever;
    final isDenied = _status == _GateStatus.denied;

    return Container(
      constraints: const BoxConstraints(maxWidth: 420),
      padding: const EdgeInsets.all(24),
      decoration: RidsTheme.luxuryCardDecoration(highlighted: true, radius: 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _iconBadge(
            isForever ? Icons.settings_rounded : Icons.my_location_rounded,
            isForever ? RidsColors.danger : RidsColors.neonGreen,
          ),
          const SizedBox(height: 20),
          const Text(
            'RIDS',
            style: TextStyle(
              color: RidsColors.neonGreen,
              fontSize: 12,
              fontWeight: FontWeight.w800,
              letterSpacing: 3,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            isForever
                ? 'Location Permission Blocked'
                : isDenied
                    ? 'Location Permission Required'
                    : 'Enable Location Access',
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: RidsColors.white,
              fontSize: 22,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            isForever
                ? 'Location access is permanently denied in Android Settings. Please open App Settings and enable Location permission to book rides, find nearby drivers, and track trips.'
                : 'Location access is required for accurate pickup detection, nearby drivers, ride booking, navigation, and live trip tracking.',
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: RidsColors.silver,
              fontSize: 14,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 20),
          const _BenefitRow(text: 'Detect your pickup address accurately'),
          const _BenefitRow(text: 'Find nearby available RIDS drivers'),
          const _BenefitRow(text: 'Enable navigation & live ride tracking'),
          const SizedBox(height: 24),
          if (isForever) ...[
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () async {
                  await Geolocator.openAppSettings();
                },
                icon: const Icon(Icons.open_in_new_rounded),
                label: const Text('Open App Settings'),
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: _checkStatusSilently,
                child: const Text('Retry'),
              ),
            ),
          ] else ...[
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _requestLocationPermission,
                icon: const Icon(Icons.location_on_rounded),
                label: Text(isDenied ? 'Retry' : 'Allow Location'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _iconBadge(IconData icon, Color accent) {
    return Container(
      width: 72,
      height: 72,
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.12),
        shape: BoxShape.circle,
        border: Border.all(color: accent.withValues(alpha: 0.6), width: 1.5),
        boxShadow: [
          BoxShadow(
            color: accent.withValues(alpha: 0.25),
            blurRadius: 22,
            spreadRadius: 1,
          ),
        ],
      ),
      child: Icon(icon, color: accent, size: 34),
    );
  }
}

class _BenefitRow extends StatelessWidget {
  final String text;
  const _BenefitRow({required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          const Icon(
            Icons.check_circle_rounded,
            size: 16,
            color: RidsColors.neonGreen,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(color: RidsColors.silver, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
