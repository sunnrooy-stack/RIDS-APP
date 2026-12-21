import 'package:flutter_test/flutter_test.dart';
import 'package:rids_customer_app/core/constants/app_strings.dart';
import 'package:rids_customer_app/core/location/location_service.dart';
import 'package:rids_customer_app/core/utils/formatters.dart';
import 'package:rids_customer_app/shared/models/rids_models.dart';

void main() {
  group('RIDS Formatters & Localization', () {
    test('formats INR currency properly', () {
      expect(RidsFormatters.inr(149), contains('149'));
      expect(RidsFormatters.inr(149), contains('₹'));
      expect(RidsFormatters.inr(125.5, decimals: true), contains('125.50'));
    });

    test('formats distance and duration', () {
      expect(RidsFormatters.distance(0.75), '750 m');
      expect(RidsFormatters.distance(5.42), '5.4 km');
      expect(RidsFormatters.duration(22), '22 min');
      expect(RidsFormatters.duration(75), '1h 15m');
    });

    test('provides English and Hindi translations', () {
      expect(RidsStrings.t('en', 'tagline'), 'YOUR CITY. YOUR RIDE. YOUR FREEDOM.');
      expect(RidsStrings.t('hi', 'home'), 'घर');
      expect(RidsStrings.t('unknown', 'appName'), 'RIDS');
    });
  });

  group('Domain Models & State Machine Rules', () {
    test('TripStatus cancellation & active flags match backend rules', () {
      expect(TripStatus.searchingForDriver.isActive, isTrue);
      expect(TripStatus.searchingForDriver.canCancel, isTrue);
      expect(TripStatus.driverReachedPickup.canCancel, isTrue);
      expect(TripStatus.tripStarted.isActive, isTrue);
      expect(TripStatus.tripStarted.canCancel, isFalse);
      expect(TripStatus.tripCompleted.isActive, isFalse);
      expect(TripStatus.tripCancelled.isActive, isFalse);
    });

    test('parses VehicleEstimate and TripModel JSON accurately', () {
      final est = VehicleEstimate.fromJson({
        'vehicleCategory': 'AUTO',
        'serviceName': 'Auto',
        'capacity': 3,
        'distanceKm': 4.2,
        'durationMin': 14,
        'etaMinutes': 3,
        'availableDriverCount': 2,
        'fareBreakdown': {
          'baseFare': 30,
          'distanceFare': 50.4,
          'timeFare': 21,
          'taxes': 5.07,
          'discountAmount': 25,
          'finalEstimatedFare': 81.47,
        },
        'couponApplied': 'AUTO25',
      });

      expect(est.vehicleCategory, VehicleCategory.auto);
      expect(est.availableDriverCount, 2);
      expect(est.fareBreakdown.discountAmount, 25);
      expect(est.fareBreakdown.finalEstimatedFare, 81.47);
    });

    test('decodes Google encoded polyline string', () {
      final points = LocationService.decodeEncodedPolyline('_p~iF~ps|U_ulLnnqC');
      expect(points.length, 2);
      expect(points.first[0], closeTo(38.5, 0.01));
      expect(points.first[1], closeTo(-120.2, 0.01));
    });
  });
}
