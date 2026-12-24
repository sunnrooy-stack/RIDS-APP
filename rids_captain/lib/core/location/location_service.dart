import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import '../config/app_config.dart';

enum CaptainGpsStatus { granted, denied, deniedForever, serviceDisabled }

class CaptainLocationService {
  final Dio _dio = Dio(BaseOptions(connectTimeout: const Duration(seconds: 8)));

  Future<CaptainGpsStatus> checkAndRequestPermission() async {
    final enabled = await Geolocator.isLocationServiceEnabled();
    if (!enabled) return CaptainGpsStatus.serviceDisabled;

    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
    }
    if (perm == LocationPermission.denied) return CaptainGpsStatus.denied;
    if (perm == LocationPermission.deniedForever) {
      return CaptainGpsStatus.deniedForever;
    }
    return CaptainGpsStatus.granted;
  }

  Future<Position?> getCurrentPosition() async {
    final status = await checkAndRequestPermission();
    if (status != CaptainGpsStatus.granted) return null;
    return Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        timeLimit: Duration(seconds: 10),
      ),
    );
  }

  Stream<Position> positionStream({
    bool activeRide = false,
    int intervalSeconds = 12,
    int minDistanceMeters = 15,
  }) {
    final safeInterval = Duration(
      seconds: (activeRide ? intervalSeconds.clamp(3, 15) : intervalSeconds.clamp(8, 60)),
    );
    final safeDistance = activeRide
        ? minDistanceMeters.clamp(5, 25)
        : minDistanceMeters.clamp(10, 50);

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return Geolocator.getPositionStream(
        locationSettings: AndroidSettings(
          accuracy: activeRide ? LocationAccuracy.bestForNavigation : LocationAccuracy.high,
          distanceFilter: safeDistance,
          intervalDuration: safeInterval,
          foregroundNotificationConfig: ForegroundNotificationConfig(
            notificationTitle:
                activeRide ? 'RIDS Captain — Active Ride' : 'RIDS Captain — Online',
            notificationText: activeRide
                ? 'Sharing live trip location with your passenger & RIDS Dispatch.'
                : 'Available for nearby RIDS rides. Go offline anytime to stop sharing.',
            enableWakeLock: activeRide,
          ),
        ),
      );
    }

    return Geolocator.getPositionStream(
      locationSettings: LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: safeDistance,
      ),
    );
  }

  Future<String> reverseGeocode(double lat, double lng) async {
    try {
      final placemarks = await placemarkFromCoordinates(lat, lng);
      if (placemarks.isNotEmpty) {
        final p = placemarks.first;
        final parts = [p.subLocality, p.locality, p.administrativeArea]
            .where((e) => e != null && e.trim().isNotEmpty)
            .toSet()
            .toList();
        if (parts.isNotEmpty) return parts.join(', ');
      }
    } catch (_) {}
    return '${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
  }

  Future<List<List<double>>> getRoutePolyline(
    double originLat,
    double originLng,
    double destLat,
    double destLng,
  ) async {
    final key = AppConfig.googleMapsApiKey;
    if (key.isNotEmpty && !key.contains('your_google_maps')) {
      try {
        final res = await _dio.get(
          'https://maps.googleapis.com/maps/api/directions/json',
          queryParameters: {
            'origin': '$originLat,$originLng',
            'destination': '$destLat,$destLng',
            'mode': 'driving',
            'key': key,
          },
        );
        final routes = (res.data['routes'] as List?) ?? [];
        if (routes.isNotEmpty) {
          final enc = routes.first['overview_polyline']?['points'] as String?;
          if (enc != null && enc.isNotEmpty) {
            return decodePolyline(enc);
          }
        }
      } catch (_) {}
    }
    return [
      [originLat, originLng],
      [destLat, destLng],
    ];
  }

  static List<List<double>> decodePolyline(String encoded) {
    final List<List<double>> pts = [];
    int idx = 0, lat = 0, lng = 0;
    while (idx < encoded.length) {
      int b, shift = 0, result = 0;
      do {
        b = encoded.codeUnitAt(idx++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      lat += ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      shift = 0;
      result = 0;
      do {
        b = encoded.codeUnitAt(idx++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      lng += ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      pts.add([lat / 1E5, lng / 1E5]);
    }
    return pts;
  }
}
