enum VehicleCategory {
  bike('BIKE', 'Bike', 1),
  auto('AUTO', 'Auto', 3),
  miniCab('MINI_CAB', 'Mini Cab', 4),
  sedan('SEDAN', 'Sedan', 4),
  suv('SUV', 'SUV', 6);

  final String apiValue;
  final String label;
  final int defaultCapacity;

  const VehicleCategory(this.apiValue, this.label, this.defaultCapacity);

  static VehicleCategory fromApi(String value) {
    return VehicleCategory.values.firstWhere(
      (e) => e.apiValue == value,
      orElse: () => VehicleCategory.miniCab,
    );
  }
}

enum TripStatus {
  searchingForDriver('SEARCHING_FOR_DRIVER', 'Searching for Driver'),
  driverAssigned('DRIVER_ASSIGNED', 'Driver Assigned'),
  driverArriving('DRIVER_ARRIVING', 'Driver Arriving'),
  driverReachedPickup('DRIVER_REACHED_PICKUP', 'Driver Reached Pickup'),
  tripStarted('TRIP_STARTED', 'Trip Started'),
  tripInProgress('TRIP_IN_PROGRESS', 'Trip In Progress'),
  tripCompleted('TRIP_COMPLETED', 'Trip Completed'),
  tripCancelled('TRIP_CANCELLED', 'Trip Cancelled');

  final String apiValue;
  final String displayLabel;

  const TripStatus(this.apiValue, this.displayLabel);

  static TripStatus fromApi(String value) {
    return TripStatus.values.firstWhere(
      (e) => e.apiValue == value,
      orElse: () => TripStatus.searchingForDriver,
    );
  }

  bool get isActive =>
      this != TripStatus.tripCompleted && this != TripStatus.tripCancelled;

  bool get canCancel =>
      this == TripStatus.searchingForDriver ||
      this == TripStatus.driverAssigned ||
      this == TripStatus.driverArriving ||
      this == TripStatus.driverReachedPickup;
}

enum PaymentMethod {
  upi('UPI', 'UPI'),
  cash('CASH', 'Cash'),
  online('ONLINE', 'Online Payment'),
  card('CARD', 'Card');

  final String apiValue;
  final String label;

  const PaymentMethod(this.apiValue, this.label);

  static PaymentMethod fromApi(String value) {
    return PaymentMethod.values.firstWhere(
      (e) => e.apiValue == value,
      orElse: () => PaymentMethod.upi,
    );
  }
}

class GeoPoint {
  final String address;
  final double lat;
  final double lng;

  const GeoPoint({
    required this.address,
    required this.lat,
    required this.lng,
  });

  factory GeoPoint.fromJson(Map<String, dynamic> json) => GeoPoint(
        address: json['address'] as String? ?? '',
        lat: (json['lat'] as num).toDouble(),
        lng: (json['lng'] as num).toDouble(),
      );

  Map<String, dynamic> toJson() => {
        'address': address,
        'lat': lat,
        'lng': lng,
      };
}

class UserProfile {
  final String id;
  final String phone;
  final String? fullName;
  final String? email;
  final String? photoUrl;
  final bool termsAccepted;
  final String language;
  final String referralCode;
  final bool isProfileComplete;

  const UserProfile({
    required this.id,
    required this.phone,
    this.fullName,
    this.email,
    this.photoUrl,
    required this.termsAccepted,
    required this.language,
    required this.referralCode,
    required this.isProfileComplete,
  });

  factory UserProfile.fromJson(Map<String, dynamic> json) => UserProfile(
        id: json['id'] as String,
        phone: json['phone'] as String,
        fullName: json['fullName'] as String?,
        email: json['email'] as String?,
        photoUrl: json['photoUrl'] as String?,
        termsAccepted: json['termsAccepted'] as bool? ?? false,
        language: json['language'] as String? ?? 'en',
        referralCode: json['referralCode'] as String? ?? '',
        isProfileComplete: json['isProfileComplete'] as bool? ?? false,
      );
}

class SavedPlace {
  final String id;
  final String label;
  final String placeType;
  final String address;
  final double lat;
  final double lng;

  const SavedPlace({
    required this.id,
    required this.label,
    required this.placeType,
    required this.address,
    required this.lat,
    required this.lng,
  });

  factory SavedPlace.fromJson(Map<String, dynamic> json) => SavedPlace(
        id: json['id'] as String,
        label: json['label'] as String,
        placeType: json['placeType'] as String,
        address: json['address'] as String,
        lat: (json['lat'] as num).toDouble(),
        lng: (json['lng'] as num).toDouble(),
      );

  GeoPoint toGeoPoint() => GeoPoint(address: address, lat: lat, lng: lng);
}

class EmergencyContact {
  final String id;
  final String name;
  final String phone;
  final String? relationship;

  const EmergencyContact({
    required this.id,
    required this.name,
    required this.phone,
    this.relationship,
  });

  factory EmergencyContact.fromJson(Map<String, dynamic> json) =>
      EmergencyContact(
        id: json['id'] as String,
        name: json['name'] as String,
        phone: json['phone'] as String,
        relationship: json['relationship'] as String?,
      );
}

class NearbyDriver {
  final String id;
  final VehicleCategory vehicleCategory;
  final double lat;
  final double lng;
  final double heading;
  final double distanceKm;
  final int etaMinutes;

  const NearbyDriver({
    required this.id,
    required this.vehicleCategory,
    required this.lat,
    required this.lng,
    required this.heading,
    required this.distanceKm,
    required this.etaMinutes,
  });

  factory NearbyDriver.fromJson(Map<String, dynamic> json) => NearbyDriver(
        id: json['id'] as String,
        vehicleCategory:
            VehicleCategory.fromApi(json['vehicleCategory'] as String),
        lat: (json['lat'] as num).toDouble(),
        lng: (json['lng'] as num).toDouble(),
        heading: (json['heading'] as num? ?? 0).toDouble(),
        distanceKm: (json['distanceKm'] as num? ?? 0).toDouble(),
        etaMinutes: (json['etaMinutes'] as num? ?? 3).toInt(),
      );
}

class FareBreakdown {
  final double baseFare;
  final double distanceFare;
  final double timeFare;
  final double taxes;
  final double discountAmount;
  final String? couponCode;
  final double finalEstimatedFare;
  final double? finalFare;

  const FareBreakdown({
    required this.baseFare,
    required this.distanceFare,
    required this.timeFare,
    required this.taxes,
    required this.discountAmount,
    this.couponCode,
    required this.finalEstimatedFare,
    this.finalFare,
  });

  factory FareBreakdown.fromJson(Map<String, dynamic> json) => FareBreakdown(
        baseFare: (json['baseFare'] as num).toDouble(),
        distanceFare: (json['distanceFare'] as num).toDouble(),
        timeFare: (json['timeFare'] as num).toDouble(),
        taxes: (json['taxes'] as num).toDouble(),
        discountAmount: (json['discountAmount'] as num? ?? 0).toDouble(),
        couponCode: json['couponCode'] as String?,
        finalEstimatedFare: ((json['finalEstimatedFare'] ??
                json['estimatedFare'] ??
                0) as num)
            .toDouble(),
        finalFare: (json['finalFare'] as num?)?.toDouble(),
      );
}

class VehicleEstimate {
  final VehicleCategory vehicleCategory;
  final String serviceName;
  final int capacity;
  final double distanceKm;
  final int durationMin;
  final int? etaMinutes;
  final int availableDriverCount;
  final FareBreakdown fareBreakdown;
  final String? couponApplied;
  final String? couponError;

  const VehicleEstimate({
    required this.vehicleCategory,
    required this.serviceName,
    required this.capacity,
    required this.distanceKm,
    required this.durationMin,
    this.etaMinutes,
    required this.availableDriverCount,
    required this.fareBreakdown,
    this.couponApplied,
    this.couponError,
  });

  factory VehicleEstimate.fromJson(Map<String, dynamic> json) =>
      VehicleEstimate(
        vehicleCategory:
            VehicleCategory.fromApi(json['vehicleCategory'] as String),
        serviceName: json['serviceName'] as String,
        capacity: (json['capacity'] as num).toInt(),
        distanceKm: (json['distanceKm'] as num).toDouble(),
        durationMin: (json['durationMin'] as num).toInt(),
        etaMinutes: (json['etaMinutes'] as num?)?.toInt(),
        availableDriverCount:
            (json['availableDriverCount'] as num? ?? 0).toInt(),
        fareBreakdown: FareBreakdown.fromJson(
          json['fareBreakdown'] as Map<String, dynamic>,
        ),
        couponApplied: json['couponApplied'] as String?,
        couponError: json['couponError'] as String?,
      );
}

class DriverInfo {
  final String id;
  final String fullName;
  final String phone;
  final String? photoUrl;
  final double rating;
  final int ratingCount;
  final String vehicleCategory;
  final String vehicleModel;
  final String vehicleColor;
  final String registrationNumber;
  final bool verified;
  final double? currentLat;
  final double? currentLng;
  final double? heading;

  const DriverInfo({
    required this.id,
    required this.fullName,
    required this.phone,
    this.photoUrl,
    required this.rating,
    required this.ratingCount,
    required this.vehicleCategory,
    required this.vehicleModel,
    required this.vehicleColor,
    required this.registrationNumber,
    required this.verified,
    this.currentLat,
    this.currentLng,
    this.heading,
  });

  factory DriverInfo.fromJson(Map<String, dynamic> json) => DriverInfo(
        id: json['id'] as String,
        fullName: json['fullName'] as String,
        phone: json['phone'] as String,
        photoUrl: json['photoUrl'] as String?,
        rating: (json['rating'] as num? ?? 5.0).toDouble(),
        ratingCount: (json['ratingCount'] as num? ?? 0).toInt(),
        vehicleCategory: json['vehicleCategory'] as String,
        vehicleModel: json['vehicleModel'] as String,
        vehicleColor: json['vehicleColor'] as String,
        registrationNumber: json['registrationNumber'] as String,
        verified: json['verified'] as bool? ?? true,
        currentLat: (json['currentLat'] as num?)?.toDouble(),
        currentLng: (json['currentLng'] as num?)?.toDouble(),
        heading: (json['heading'] as num?)?.toDouble(),
      );
}

class TripMessage {
  final String id;
  final String senderRole;
  final String message;
  final String createdAt;

  const TripMessage({
    required this.id,
    required this.senderRole,
    required this.message,
    required this.createdAt,
  });

  factory TripMessage.fromJson(Map<String, dynamic> json) => TripMessage(
        id: json['id'] as String,
        senderRole: json['senderRole'] as String,
        message: json['message'] as String,
        createdAt: json['createdAt'] as String,
      );
}

class TripModel {
  final String id;
  final String bookingCode;
  final VehicleCategory vehicleCategory;
  final TripStatus status;
  final GeoPoint pickup;
  final GeoPoint drop;
  final double distanceKm;
  final int durationMin;
  final FareBreakdown fareBreakdown;
  final PaymentMethod paymentMethod;
  final String paymentStatus;
  final String startOtp;
  final String shareToken;
  final int? etaMinutes;
  final DriverInfo? driver;
  final bool hasRating;
  final List<TripMessage> messages;
  final String createdAt;

  const TripModel({
    required this.id,
    required this.bookingCode,
    required this.vehicleCategory,
    required this.status,
    required this.pickup,
    required this.drop,
    required this.distanceKm,
    required this.durationMin,
    required this.fareBreakdown,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.startOtp,
    required this.shareToken,
    this.etaMinutes,
    this.driver,
    required this.hasRating,
    required this.messages,
    required this.createdAt,
  });

  factory TripModel.fromJson(Map<String, dynamic> json) => TripModel(
        id: json['id'] as String,
        bookingCode: json['bookingCode'] as String,
        vehicleCategory:
            VehicleCategory.fromApi(json['vehicleCategory'] as String),
        status: TripStatus.fromApi(json['status'] as String),
        pickup: GeoPoint.fromJson(json['pickup'] as Map<String, dynamic>),
        drop: GeoPoint.fromJson(json['drop'] as Map<String, dynamic>),
        distanceKm: (json['distanceKm'] as num).toDouble(),
        durationMin: (json['durationMin'] as num).toInt(),
        fareBreakdown: FareBreakdown.fromJson(
          json['fareBreakdown'] as Map<String, dynamic>,
        ),
        paymentMethod:
            PaymentMethod.fromApi(json['paymentMethod'] as String),
        paymentStatus: json['paymentStatus'] as String? ?? 'PENDING',
        startOtp: json['startOtp'] as String? ?? '',
        shareToken: json['shareToken'] as String? ?? '',
        etaMinutes: (json['etaMinutes'] as num?)?.toInt(),
        driver: json['driver'] != null
            ? DriverInfo.fromJson(json['driver'] as Map<String, dynamic>)
            : null,
        hasRating: json['rating'] != null,
        messages: ((json['messages'] as List?) ?? [])
            .map((e) => TripMessage.fromJson(e as Map<String, dynamic>))
            .toList(),
        createdAt: json['createdAt'] as String,
      );
}

class CouponModel {
  final String code;
  final String title;
  final String description;
  final String discountType;
  final double discountValue;
  final double maxDiscount;
  final double minBookingAmount;
  final String expiresAt;

  const CouponModel({
    required this.code,
    required this.title,
    required this.description,
    required this.discountType,
    required this.discountValue,
    required this.maxDiscount,
    required this.minBookingAmount,
    required this.expiresAt,
  });

  factory CouponModel.fromJson(Map<String, dynamic> json) => CouponModel(
        code: json['code'] as String,
        title: json['title'] as String,
        description: json['description'] as String,
        discountType: json['discountType'] as String,
        discountValue: (json['discountValue'] as num).toDouble(),
        maxDiscount: (json['maxDiscount'] as num).toDouble(),
        minBookingAmount: (json['minBookingAmount'] as num? ?? 0).toDouble(),
        expiresAt: json['expiresAt'] as String,
      );
}

class AppNotification {
  final String id;
  final String title;
  final String body;
  final String type;
  final bool isRead;
  final String createdAt;

  const AppNotification({
    required this.id,
    required this.title,
    required this.body,
    required this.type,
    required this.isRead,
    required this.createdAt,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) =>
      AppNotification(
        id: json['id'] as String,
        title: json['title'] as String,
        body: json['body'] as String,
        type: json['type'] as String,
        isRead: json['isRead'] as bool? ?? false,
        createdAt: json['createdAt'] as String,
      );
}

class PaymentRecord {
  final String id;
  final String tripId;
  final String? bookingCode;
  final double amount;
  final String method;
  final String status;
  final String? receiptNumber;
  final String? refundStatus;
  final String? failureReason;
  final String createdAt;

  const PaymentRecord({
    required this.id,
    required this.tripId,
    this.bookingCode,
    required this.amount,
    required this.method,
    required this.status,
    this.receiptNumber,
    this.refundStatus,
    this.failureReason,
    required this.createdAt,
  });

  factory PaymentRecord.fromJson(Map<String, dynamic> json) => PaymentRecord(
        id: json['id'] as String,
        tripId: json['tripId'] as String,
        bookingCode: json['bookingCode'] as String?,
        amount: (json['amount'] as num).toDouble(),
        method: json['method'] as String,
        status: json['status'] as String,
        receiptNumber: json['receiptNumber'] as String?,
        refundStatus: json['refundStatus'] as String?,
        failureReason: json['failureReason'] as String?,
        createdAt: json['createdAt'] as String,
      );
}
