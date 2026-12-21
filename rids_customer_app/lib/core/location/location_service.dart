import 'package:dio/dio.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import '../config/app_config.dart';

enum GpsPermissionStatus {
  granted,
  denied,
  deniedForever,
  serviceDisabled,
}

class PlaceSuggestion {
  final String placeId;
  final String primaryText;
  final String secondaryText;
  final String description;

  const PlaceSuggestion({
    required this.placeId,
    required this.primaryText,
    required this.secondaryText,
    required this.description,
  });
}

class PlaceCoordinates {
  final double lat;
  final double lng;
  final String address;

  const PlaceCoordinates({
    required this.lat,
    required this.lng,
    required this.address,
  });
}

class LocationService {
  final Dio _placesDio = Dio(
    BaseOptions(connectTimeout: const Duration(seconds: 8)),
  );

  Future<GpsPermissionStatus> checkAndRequestPermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      return GpsPermissionStatus.serviceDisabled;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.denied) {
      return GpsPermissionStatus.denied;
    }
    if (permission == LocationPermission.deniedForever) {
      return GpsPermissionStatus.deniedForever;
    }
    return GpsPermissionStatus.granted;
  }

  Future<Position?> getCurrentPosition() async {
    final status = await checkAndRequestPermission();
    if (status != GpsPermissionStatus.granted) return null;
    return Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        timeLimit: Duration(seconds: 10),
      ),
    );
  }

  Future<String> reverseGeocode(double lat, double lng) async {
    try {
      final placemarks = await placemarkFromCoordinates(lat, lng);
      if (placemarks.isNotEmpty) {
        final p = placemarks.first;
        final parts = [
          p.name,
          p.subLocality,
          p.locality,
          p.administrativeArea,
        ].where((e) => e != null && e.trim().isNotEmpty).toSet().toList();
        if (parts.isNotEmpty) {
          return parts.join(', ');
        }
      }
    } catch (_) {
      // Fallback to Google Geocoding REST if platform geocoder unavailable
      final key = AppConfig.googleMapsApiKey;
      if (key.isNotEmpty && !key.contains('your_google_maps')) {
        try {
          final res = await _placesDio.get(
            'https://maps.googleapis.com/maps/api/geocode/json',
            queryParameters: {'latlng': '$lat,$lng', 'key': key},
          );
          final results = (res.data['results'] as List?) ?? [];
          if (results.isNotEmpty) {
            return results.first['formatted_address'] as String? ??
                '${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
          }
        } catch (_) {}
      }
    }
    return '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}';
  }

  Future<List<PlaceSuggestion>> autocompletePlaces(
    String query, {
    double? biasLat,
    double? biasLng,
  }) async {
    final trimmed = query.trim();
    if (trimmed.length < 2) return [];
    final key = AppConfig.googleMapsApiKey;
    if (key.isEmpty || key.contains('your_google_maps')) {
      return [];
    }

    try {
      final params = <String, dynamic>{
        'input': trimmed,
        'components': 'country:in',
        'key': key,
      };
      if (biasLat != null && biasLng != null) {
        params['location'] = '$biasLat,$biasLng';
        params['radius'] = 30000;
      }

      final res = await _placesDio.get(
        'https://maps.googleapis.com/maps/api/place/autocomplete/json',
        queryParameters: params,
      );
      final predictions = (res.data['predictions'] as List?) ?? [];
      return predictions.map((item) {
        final fmt = (item['structured_formatting'] as Map?) ?? {};
        return PlaceSuggestion(
          placeId: item['place_id'] as String? ?? '',
          primaryText: fmt['main_text'] as String? ??
              (item['description'] as String? ?? ''),
          secondaryText: fmt['secondary_text'] as String? ?? '',
          description: item['description'] as String? ?? '',
        );
      }).toList();
    } catch (_) {
      return [];
    }
  }

  Future<PlaceCoordinates?> getPlaceDetails(String placeId) async {
    final key = AppConfig.googleMapsApiKey;
    if (key.isEmpty || key.contains('your_google_maps')) return null;

    try {
      final res = await _placesDio.get(
        'https://maps.googleapis.com/maps/api/place/details/json',
        queryParameters: {
          'place_id': placeId,
          'fields': 'geometry,formatted_address,name',
          'key': key,
        },
      );
      final result = res.data['result'] as Map<String, dynamic>?;
      if (result == null) return null;
      final loc = result['geometry']?['location'] as Map<String, dynamic>?;
      if (loc == null) return null;
      return PlaceCoordinates(
        lat: (loc['lat'] as num).toDouble(),
        lng: (loc['lng'] as num).toDouble(),
        address: result['formatted_address'] as String? ??
            (result['name'] as String? ?? ''),
      );
    } catch (_) {
      return null;
    }
  }

  Future<List<List<double>>> getRoutePolylinePoints(
    double originLat,
    double originLng,
    double destLat,
    double destLng,
  ) async {
    final key = AppConfig.googleMapsApiKey;
    if (key.isNotEmpty && !key.contains('your_google_maps')) {
      try {
        final res = await _placesDio.get(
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
          final encoded =
              routes.first['overview_polyline']?['points'] as String?;
          if (encoded != null && encoded.isNotEmpty) {
            return decodeEncodedPolyline(encoded);
          }
        }
      } catch (_) {}
    }
    return [
      [originLat, originLng],
      [destLat, destLng],
    ];
  }

  static List<List<double>> decodeEncodedPolyline(String encoded) {
    final List<List<double>> points = [];
    int index = 0;
    int lat = 0;
    int lng = 0;

    while (index < encoded.length) {
      int b;
      int shift = 0;
      int result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      final dlat = ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      final dlng = ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      lng += dlng;

      points.add([lat / 1E5, lng / 1E5]);
    }
    return points;
  }
}
