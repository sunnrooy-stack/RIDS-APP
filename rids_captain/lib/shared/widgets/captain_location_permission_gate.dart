import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/theme/captain_theme.dart';
import '../services/captain_remote_config_service.dart';

enum _CaptainGateStatus {
  checking,
  promptInitial,
  denied,
  deniedForever,
  serviceDisabled,
  granted,
}

class CaptainLocationPermissionGate extends ConsumerStatefulWidget {
  final Widget child;

  const CaptainLocationPermissionGate({super.key, required this.child});

  @override
  ConsumerState<CaptainLocationPermissionGate> createState() =>
      _CaptainLocationPermissionGateState();
}

class _CaptainLocationPermissionGateState
    extends ConsumerState<CaptainLocationPermissionGate>
    with WidgetsBindingObserver {
  _CaptainGateStatus _status = _CaptainGateStatus.checking;
  bool _hasRequestedOnce = false;
  bool _requestInFlight = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkStatusSilently();
    Future.microtask(
      () => ref.read(captainRemoteConfigProvider.notifier).refresh(),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _checkStatusSilently();
      ref.read(captainRemoteConfigProvider.notifier).refresh();
    }
  }

  Future<void> _checkStatusSilently() async {
    try {
      final perm = await Geolocator.checkPermission();
      if (!mounted) return;

      if (perm == LocationPermission.deniedForever) {
        setState(() => _status = _CaptainGateStatus.deniedForever);
        return;
      }

      if (perm == LocationPermission.denied ||
          perm == LocationPermission.unableToDetermine) {
        setState(
          () => _status = _hasRequestedOnce
              ? _CaptainGateStatus.denied
              : _CaptainGateStatus.promptInitial,
        );
        return;
      }

      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!mounted) return;

      if (!enabled) {
        setState(() => _status = _CaptainGateStatus.serviceDisabled);
        return;
      }

      setState(() => _status = _CaptainGateStatus.granted);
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
        setState(() => _status = _CaptainGateStatus.denied);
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
        setState(() => _status = _CaptainGateStatus.deniedForever);
        return;
      }
      if (perm == LocationPermission.denied ||
          perm == LocationPermission.unableToDetermine) {
        setState(() => _status = _CaptainGateStatus.denied);
        return;
      }

      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!mounted) return;

      if (!enabled) {
        setState(() => _status = _CaptainGateStatus.serviceDisabled);
        return;
      }

      setState(() => _status = _CaptainGateStatus.granted);
    } finally {
      _requestInFlight = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_status == _CaptainGateStatus.granted) {
      return widget.child;
    }

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: _status == _CaptainGateStatus.checking
                ? const Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircularProgressIndicator(color: CaptainColors.neonGreen),
                      SizedBox(height: 16),
                      Text(
                        'Checking Captain GPS access...',
                        style: TextStyle(color: CaptainColors.silver),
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
    if (_status == _CaptainGateStatus.serviceDisabled) {
      return Container(
        constraints: const BoxConstraints(maxWidth: 420),
        padding: const EdgeInsets.all(24),
        decoration: CaptainTheme.cardDecoration(goldAccent: true, radius: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _iconBadge(Icons.location_off_rounded, CaptainColors.warning),
            const SizedBox(height: 20),
            const Text(
              'Location Services Are Disabled',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: CaptainColors.white,
                fontSize: 21,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            const Text(
              'Please enable your device location to use this application.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: CaptainColors.silver,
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

    final isForever = _status == _CaptainGateStatus.deniedForever;
    final isDenied = _status == _CaptainGateStatus.denied;

    return Container(
      constraints: const BoxConstraints(maxWidth: 420),
      padding: const EdgeInsets.all(24),
      decoration: CaptainTheme.cardDecoration(highlighted: !isForever, radius: 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _iconBadge(
            isForever ? Icons.settings_rounded : Icons.navigation_rounded,
            isForever ? CaptainColors.danger : CaptainColors.gold,
          ),
          const SizedBox(height: 20),
          const Text(
            'RIDS CAPTAIN',
            style: TextStyle(
              color: CaptainColors.gold,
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
                    : 'Allow Captain Location',
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: CaptainColors.white,
              fontSize: 22,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            isForever
                ? 'Location access is permanently denied in Android Settings. Please open App Settings and enable Location permission to go online, receive nearby ride requests, and navigate active trips.'
                : 'Location access is required for pickup navigation, matching nearby ride requests, active-trip live tracking, and fleet safety. Location tracking stops automatically when you go offline.',
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: CaptainColors.silver,
              fontSize: 14,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 20),
          const _CaptainBenefitRow(text: 'Receive nearby RIDS ride requests'),
          const _CaptainBenefitRow(text: 'Navigate accurately to pickup & drop'),
          const _CaptainBenefitRow(
            text: 'Active-ride tracking only while online',
          ),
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
        color: accent.withValues(alpha: 0.14),
        shape: BoxShape.circle,
        border: Border.all(color: accent.withValues(alpha: 0.65), width: 1.5),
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

class _CaptainBenefitRow extends StatelessWidget {
  final String text;
  const _CaptainBenefitRow({required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          const Icon(
            Icons.check_circle_rounded,
            size: 16,
            color: CaptainColors.neonGreen,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(color: CaptainColors.silver, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
