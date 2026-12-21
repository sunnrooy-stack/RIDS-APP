import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/location/location_service.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class LocationSelectionScreen extends ConsumerStatefulWidget {
  final String? saveType;

  const LocationSelectionScreen({super.key, this.saveType});

  @override
  ConsumerState<LocationSelectionScreen> createState() =>
      _LocationSelectionScreenState();
}

class _LocationSelectionScreenState
    extends ConsumerState<LocationSelectionScreen> {
  final _pickupController = TextEditingController();
  final _dropController = TextEditingController();
  final _pickupFocus = FocusNode();
  final _dropFocus = FocusNode();

  bool _editingPickup = false;
  bool _showMapPinPicker = false;
  GoogleMapController? _mapController;
  String? _darkMapStyle;
  LatLng _pinLatLng = const LatLng(12.9716, 77.5946);
  String _pinAddress = 'Move map to adjust location';
  List<PlaceSuggestion> _suggestions = [];
  Timer? _debounce;
  bool _loadingGps = false;

  @override
  void initState() {
    super.initState();
    _loadMapStyle();
    final booking = ref.read(bookingFlowProvider);
    if (booking.pickup != null) {
      _pickupController.text = booking.pickup!.address;
      _pinLatLng = LatLng(booking.pickup!.lat, booking.pickup!.lng);
    }
    if (booking.drop != null) {
      _dropController.text = booking.drop!.address;
    }
    _editingPickup = widget.saveType == null && booking.pickup == null;
    _pickupFocus.addListener(() {
      if (_pickupFocus.hasFocus) setState(() => _editingPickup = true);
    });
    _dropFocus.addListener(() {
      if (_dropFocus.hasFocus) setState(() => _editingPickup = false);
    });
  }

  Future<void> _loadMapStyle() async {
    try {
      _darkMapStyle = await rootBundle.loadString('assets/map_style_dark.json');
      if (mounted) setState(() {});
    } catch (_) {}
  }

  void _onSearchChanged(String query) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () async {
      final pickup = ref.read(bookingFlowProvider).pickup;
      final results = await ref.read(locationServiceProvider).autocompletePlaces(
            query,
            biasLat: pickup?.lat ?? _pinLatLng.latitude,
            biasLng: pickup?.lng ?? _pinLatLng.longitude,
          );
      if (mounted) {
        setState(() => _suggestions = results);
      }
    });
  }

  Future<void> _detectCurrentLocation() async {
    setState(() => _loadingGps = true);
    final locService = ref.read(locationServiceProvider);
    final status = await locService.checkAndRequestPermission();
    if (!mounted) return;

    if (status != GpsPermissionStatus.granted) {
      setState(() => _loadingGps = false);
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: RidsColors.charcoal,
          title: const Text('Location Permission Needed'),
          content: const Text(
            'RIDS uses your GPS location only when you book or track a ride, so your driver finds your exact pickup spot.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }

    final pos = await locService.getCurrentPosition();
    if (pos != null && mounted) {
      final addr = await locService.reverseGeocode(pos.latitude, pos.longitude);
      final point = GeoPoint(address: addr, lat: pos.latitude, lng: pos.longitude);
      if (_editingPickup) {
        ref.read(bookingFlowProvider.notifier).setPickup(point);
        _pickupController.text = addr;
      } else {
        ref.read(bookingFlowProvider.notifier).setDrop(point);
        _dropController.text = addr;
      }
      _pinLatLng = LatLng(pos.latitude, pos.longitude);
    }
    if (mounted) setState(() => _loadingGps = false);
  }

  Future<void> _selectSuggestion(PlaceSuggestion s) async {
    final details =
        await ref.read(locationServiceProvider).getPlaceDetails(s.placeId);
    if (details == null || !mounted) return;
    final point = GeoPoint(
      address: details.address.isNotEmpty ? details.address : s.description,
      lat: details.lat,
      lng: details.lng,
    );
    await _applySelectedPoint(point);
  }

  Future<void> _applySelectedPoint(GeoPoint point) async {
    if (widget.saveType != null) {
      await ref.read(apiClientProvider).post(
        ApiEndpoints.savedPlaces,
        data: {
          'label': widget.saveType == 'HOME' ? 'Home' : 'Work',
          'placeType': widget.saveType,
          'address': point.address,
          'lat': point.lat,
          'lng': point.lng,
        },
      );
      ref.invalidate(savedPlacesProvider);
      if (mounted) context.pop();
      return;
    }

    if (_editingPickup) {
      ref.read(bookingFlowProvider.notifier).setPickup(point);
      _pickupController.text = point.address;
      setState(() {
        _suggestions = [];
        _editingPickup = false;
      });
      _dropFocus.requestFocus();
    } else {
      ref.read(bookingFlowProvider.notifier).setDrop(point);
      _dropController.text = point.address;
      setState(() => _suggestions = []);
    }
  }

  Future<void> _confirmPinLocation() async {
    final point = GeoPoint(
      address: _pinAddress,
      lat: _pinLatLng.latitude,
      lng: _pinLatLng.longitude,
    );
    setState(() => _showMapPinPicker = false);
    await _applySelectedPoint(point);
  }

  Future<void> _saveAsPlace(String placeType, GeoPoint point) async {
    await ref.read(apiClientProvider).post(
      ApiEndpoints.savedPlaces,
      data: {
        'label': placeType == 'HOME' ? 'Home' : 'Work',
        'placeType': placeType,
        'address': point.address,
        'lat': point.lat,
        'lng': point.lng,
      },
    );
    ref.invalidate(savedPlacesProvider);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Saved as $placeType location')),
      );
    }
  }

  void _proceedToVehicles() {
    final booking = ref.read(bookingFlowProvider);
    if (booking.pickup == null || booking.drop == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select both pickup and drop locations'),
        ),
      );
      return;
    }
    context.push('/vehicles');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _pickupController.dispose();
    _dropController.dispose();
    _pickupFocus.dispose();
    _dropFocus.dispose();
    _mapController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final savedPlaces = ref.watch(savedPlacesProvider).valueOrNull ?? [];
    final booking = ref.watch(bookingFlowProvider);

    if (_showMapPinPicker) {
      return Scaffold(
        backgroundColor: RidsColors.pureBlack,
        appBar: AppBar(
          title: Text(
            _editingPickup ? 'Adjust Pickup Pin' : 'Adjust Drop Pin',
          ),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => setState(() => _showMapPinPicker = false),
          ),
        ),
        body: Stack(
          children: [
            GoogleMap(
              initialCameraPosition: CameraPosition(
                target: _pinLatLng,
                zoom: 16,
              ),
              style: _darkMapStyle,
              onMapCreated: (c) => _mapController = c,
              onCameraMove: (pos) => _pinLatLng = pos.target,
              onCameraIdle: () async {
                final addr = await ref
                    .read(locationServiceProvider)
                    .reverseGeocode(_pinLatLng.latitude, _pinLatLng.longitude);
                if (mounted) setState(() => _pinAddress = addr);
              },
            ),
            const Center(
              child: Padding(
                padding: EdgeInsets.only(bottom: 36),
                child: Icon(
                  Icons.location_pin,
                  size: 48,
                  color: RidsColors.neonGreen,
                ),
              ),
            ),
            Positioned(
              left: 16,
              right: 16,
              bottom: 24,
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: RidsTheme.luxuryCardDecoration(
                  highlighted: true,
                  radius: 18,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _pinAddress,
                      style: const TextStyle(
                        color: RidsColors.white,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 14),
                    RidsPrimaryButton(
                      label: _editingPickup ? 'Confirm Pickup' : 'Confirm Drop',
                      onPressed: _confirmPinLocation,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(
        title: Text(
          widget.saveType != null
              ? 'Save ${widget.saveType} Address'
              : 'Select Pickup & Drop',
        ),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: RidsTheme.luxuryCardDecoration(radius: 18),
              child: Column(
                children: [
                  if (widget.saveType == null) ...[
                    TextField(
                      controller: _pickupController,
                      focusNode: _pickupFocus,
                      onChanged: _onSearchChanged,
                      decoration: InputDecoration(
                        hintText: 'Search pickup address',
                        prefixIcon: const Icon(
                          Icons.radio_button_checked,
                          color: RidsColors.neonGreen,
                          size: 18,
                        ),
                        suffixIcon: IconButton(
                          icon: _loadingGps
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(
                                  Icons.my_location_rounded,
                                  color: RidsColors.neonGreen,
                                ),
                          onPressed: _detectCurrentLocation,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: _dropController,
                    focusNode: _dropFocus,
                    autofocus: widget.saveType != null || booking.pickup != null,
                    onChanged: _onSearchChanged,
                    decoration: InputDecoration(
                      hintText: widget.saveType != null
                          ? 'Search address to save'
                          : 'Where do you want to go?',
                      prefixIcon: const Icon(
                        Icons.location_on_rounded,
                        color: RidsColors.white,
                      ),
                      suffixIcon: IconButton(
                        icon: const Icon(Icons.clear, color: RidsColors.silver),
                        onPressed: () {
                          _dropController.clear();
                          setState(() => _suggestions = []);
                        },
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () =>
                              setState(() => _showMapPinPicker = true),
                          icon: const Icon(Icons.pin_drop_outlined, size: 18),
                          label: const Text('Set on Map'),
                        ),
                      ),
                      if (booking.drop != null && widget.saveType == null) ...[
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () => _saveAsPlace('HOME', booking.drop!),
                            icon: const Icon(Icons.home_outlined, size: 18),
                            label: const Text('Save Home'),
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              children: [
                if (_suggestions.isNotEmpty) ...[
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Text(
                      'SEARCH RESULTS',
                      style: TextStyle(
                        color: RidsColors.silverMuted,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.2,
                      ),
                    ),
                  ),
                  for (final s in _suggestions)
                    ListTile(
                      leading: const Icon(
                        Icons.place_outlined,
                        color: RidsColors.neonGreen,
                      ),
                      title: Text(
                        s.primaryText,
                        style: const TextStyle(color: RidsColors.white),
                      ),
                      subtitle: Text(
                        s.secondaryText,
                        style: const TextStyle(
                          color: RidsColors.silverMuted,
                          fontSize: 12,
                        ),
                      ),
                      onTap: () => _selectSuggestion(s),
                    ),
                ] else ...[
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Text(
                      'SAVED & RECENT PLACES',
                      style: TextStyle(
                        color: RidsColors.silverMuted,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.2,
                      ),
                    ),
                  ),
                  if (savedPlaces.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 18),
                      child: Text(
                        'Search an address above or tap "Set on Map" to drag and pin any pickup or drop location.',
                        style: TextStyle(color: RidsColors.silverMuted),
                      ),
                    ),
                  for (final place in savedPlaces)
                    Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      decoration: RidsTheme.luxuryCardDecoration(radius: 14),
                      child: ListTile(
                        leading: Icon(
                          place.placeType == 'HOME'
                              ? Icons.home_rounded
                              : place.placeType == 'WORK'
                                  ? Icons.work_rounded
                                  : Icons.history_rounded,
                          color: RidsColors.neonGreen,
                        ),
                        title: Text(
                          place.label,
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        subtitle: Text(
                          place.address,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: RidsColors.silverMuted,
                            fontSize: 12,
                          ),
                        ),
                        onTap: () => _applySelectedPoint(place.toGeoPoint()),
                      ),
                    ),
                ],
              ],
            ),
          ),
          if (widget.saveType == null)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: RidsPrimaryButton(
                  label: 'Confirm Locations & View Rides',
                  onPressed:
                      booking.pickup != null && booking.drop != null
                          ? _proceedToVehicles
                          : null,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
