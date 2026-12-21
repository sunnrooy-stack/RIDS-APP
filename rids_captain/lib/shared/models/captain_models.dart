enum VehicleCategory {
  bike('BIKE', 'Bike'),
  auto('AUTO', 'Auto'),
  miniCab('MINI_CAB', 'Mini Cab'),
  sedan('SEDAN', 'Sedan'),
  suv('SUV', 'SUV');

  final String apiValue;
  final String label;

  const VehicleCategory(this.apiValue, this.label);

  static VehicleCategory fromApi(String val) =>
      VehicleCategory.values.firstWhere(
        (e) => e.apiValue == val,
        orElse: () => VehicleCategory.bike,
      );
}

enum VerificationStatus {
  pending('PENDING', 'Verification Pending'),
  approved('APPROVED', 'Approved'),
  rejected('REJECTED', 'Rejected'),
  expired('EXPIRED', 'Document Expired');

  final String apiValue;
  final String label;

  const VerificationStatus(this.apiValue, this.label);

  static VerificationStatus fromApi(String val) =>
      VerificationStatus.values.firstWhere(
        (e) => e.apiValue == val,
        orElse: () => VerificationStatus.pending,
      );
}

class DriverDocument {
  final String id;
  final String docType;
  final String docNumber;
  final String? docUrl;
  final String? expiryDate;
  final String status;
  final String? rejectionReason;

  const DriverDocument({
    required this.id,
    required this.docType,
    required this.docNumber,
    this.docUrl,
    this.expiryDate,
    required this.status,
    this.rejectionReason,
  });

  factory DriverDocument.fromJson(Map<String, dynamic> j) => DriverDocument(
        id: j['id'] as String,
        docType: j['docType'] as String,
        docNumber: j['docNumber'] as String,
        docUrl: j['docUrl'] as String?,
        expiryDate: j['expiryDate'] as String?,
        status: j['status'] as String? ?? 'PENDING',
        rejectionReason: j['rejectionReason'] as String?,
      );
}

class AutoAcceptPreferences {
  final bool enabled;
  final double minTripKm;
  final double maxTripKm;
  final double minFare;
  final double maxPickupKm;
  final String? preferredPickupArea;
  final String? preferredDropArea;
  final List<VehicleCategory>? vehicleCategories;
  final String? preferredWorkingZone;

  const AutoAcceptPreferences({
    this.enabled = false,
    this.minTripKm = 0,
    this.maxTripKm = 100,
    this.minFare = 0,
    this.maxPickupKm = 5,
    this.preferredPickupArea,
    this.preferredDropArea,
    this.vehicleCategories,
    this.preferredWorkingZone,
  });

  factory AutoAcceptPreferences.fromJson(Map<String, dynamic> j) =>
      AutoAcceptPreferences(
        enabled: j['enabled'] as bool? ?? false,
        minTripKm: (j['minTripKm'] as num? ?? 0).toDouble(),
        maxTripKm: (j['maxTripKm'] as num? ?? 100).toDouble(),
        minFare: (j['minFare'] as num? ?? 0).toDouble(),
        maxPickupKm: (j['maxPickupKm'] as num? ?? 5).toDouble(),
        preferredPickupArea: j['preferredPickupArea'] as String?,
        preferredDropArea: j['preferredDropArea'] as String?,
        vehicleCategories: (j['vehicleCategories'] as List?)
            ?.map((e) => VehicleCategory.fromApi(e as String))
            .toList(),
        preferredWorkingZone: j['preferredWorkingZone'] as String?,
      );
}

class ActiveSubscription {
  final String planCode;
  final String planName;
  final double platformFeePercent;
  final String status;
  final String? expiresAt;

  const ActiveSubscription({
    required this.planCode,
    required this.planName,
    required this.platformFeePercent,
    required this.status,
    this.expiresAt,
  });

  factory ActiveSubscription.fromJson(Map<String, dynamic> j) =>
      ActiveSubscription(
        planCode: j['planCode'] as String? ?? 'FREE',
        planName: j['planName'] as String? ?? 'Free Plan',
        platformFeePercent: (j['platformFeePercent'] as num? ?? 15).toDouble(),
        status: j['status'] as String? ?? 'ACTIVE',
        expiresAt: j['expiresAt'] as String?,
      );
}

class DriverProfile {
  final String id;
  final String fullName;
  final String phone;
  final String? email;
  final String? address;
  final String? dob;
  final String? photoUrl;
  final String workingCity;
  final double rating;
  final int completedRidesCount;
  final VehicleCategory vehicleCategory;
  final String vehicleModel;
  final String vehicleColor;
  final String registrationNumber;
  final List<VehicleCategory> serviceCategories;
  final bool isOnline;
  final bool isAvailable;
  final VerificationStatus verificationStatus;
  final String? verificationNotes;
  final bool isProfileComplete;
  final String language;
  final List<DriverDocument> documents;
  final AutoAcceptPreferences autoAcceptPrefs;
  final ActiveSubscription activeSubscription;

  const DriverProfile({
    required this.id,
    required this.fullName,
    required this.phone,
    this.email,
    this.address,
    this.dob,
    this.photoUrl,
    required this.workingCity,
    required this.rating,
    required this.completedRidesCount,
    required this.vehicleCategory,
    required this.vehicleModel,
    required this.vehicleColor,
    required this.registrationNumber,
    required this.serviceCategories,
    required this.isOnline,
    required this.isAvailable,
    required this.verificationStatus,
    this.verificationNotes,
    required this.isProfileComplete,
    required this.language,
    required this.documents,
    required this.autoAcceptPrefs,
    required this.activeSubscription,
  });

  factory DriverProfile.fromJson(Map<String, dynamic> j) => DriverProfile(
        id: j['id'] as String,
        fullName: j['fullName'] as String? ?? 'RIDS Captain',
        phone: j['phone'] as String,
        email: j['email'] as String?,
        address: j['address'] as String?,
        dob: j['dob'] as String?,
        photoUrl: j['photoUrl'] as String?,
        workingCity: j['workingCity'] as String? ?? 'Bengaluru',
        rating: (j['rating'] as num? ?? 5.0).toDouble(),
        completedRidesCount: (j['completedRidesCount'] as num? ?? 0).toInt(),
        vehicleCategory: VehicleCategory.fromApi(
          j['vehicleCategory'] as String? ?? 'BIKE',
        ),
        vehicleModel: j['vehicleModel'] as String? ?? '',
        vehicleColor: j['vehicleColor'] as String? ?? '',
        registrationNumber: j['registrationNumber'] as String? ?? '',
        serviceCategories: ((j['serviceCategories'] as List?) ?? ['BIKE'])
            .map((e) => VehicleCategory.fromApi(e as String))
            .toList(),
        isOnline: j['isOnline'] as bool? ?? false,
        isAvailable: j['isAvailable'] as bool? ?? false,
        verificationStatus: VerificationStatus.fromApi(
          j['verificationStatus'] as String? ?? 'PENDING',
        ),
        verificationNotes: j['verificationNotes'] as String?,
        isProfileComplete: j['isProfileComplete'] as bool? ?? false,
        language: j['language'] as String? ?? 'en',
        documents: ((j['documents'] as List?) ?? [])
            .map((e) => DriverDocument.fromJson(e as Map<String, dynamic>))
            .toList(),
        autoAcceptPrefs: j['autoAcceptPrefs'] != null
            ? AutoAcceptPreferences.fromJson(
                j['autoAcceptPrefs'] as Map<String, dynamic>,
              )
            : const AutoAcceptPreferences(),
        activeSubscription: j['activeSubscription'] != null
            ? ActiveSubscription.fromJson(
                j['activeSubscription'] as Map<String, dynamic>,
              )
            : const ActiveSubscription(
                planCode: 'FREE',
                planName: 'Free Plan',
                platformFeePercent: 15,
                status: 'ACTIVE',
              ),
      );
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

  factory GeoPoint.fromJson(Map<String, dynamic> j) => GeoPoint(
        address: j['address'] as String? ?? '',
        lat: (j['lat'] as num).toDouble(),
        lng: (j['lng'] as num).toDouble(),
      );
}

class RideRequestModel {
  final String id;
  final String bookingCode;
  final String status;
  final String assignmentType;
  final VehicleCategory vehicleCategory;
  final String customerName;
  final String? customerPhone;
  final double customerRating;
  final GeoPoint pickup;
  final GeoPoint drop;
  final double? pickupDistanceKm;
  final double distanceKm;
  final int durationMin;
  final double estimatedFare;
  final String paymentMethod;
  final String paymentStatus;
  final String startOtp;
  final String createdAt;

  const RideRequestModel({
    required this.id,
    required this.bookingCode,
    required this.status,
    required this.assignmentType,
    required this.vehicleCategory,
    required this.customerName,
    this.customerPhone,
    required this.customerRating,
    required this.pickup,
    required this.drop,
    this.pickupDistanceKm,
    required this.distanceKm,
    required this.durationMin,
    required this.estimatedFare,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.startOtp,
    required this.createdAt,
  });

  factory RideRequestModel.fromJson(Map<String, dynamic> j) =>
      RideRequestModel(
        id: j['id'] as String,
        bookingCode: j['bookingCode'] as String,
        status: j['status'] as String,
        assignmentType: j['assignmentType'] as String? ?? 'MANUAL',
        vehicleCategory:
            VehicleCategory.fromApi(j['vehicleCategory'] as String),
        customerName: j['customerName'] as String? ?? 'RIDS Passenger',
        customerPhone: j['customerPhone'] as String?,
        customerRating: (j['customerRating'] as num? ?? 4.9).toDouble(),
        pickup: GeoPoint.fromJson(j['pickup'] as Map<String, dynamic>),
        drop: GeoPoint.fromJson(j['drop'] as Map<String, dynamic>),
        pickupDistanceKm: (j['pickupDistanceKm'] as num?)?.toDouble(),
        distanceKm: (j['distanceKm'] as num).toDouble(),
        durationMin: (j['durationMin'] as num).toInt(),
        estimatedFare: (j['estimatedFare'] as num).toDouble(),
        paymentMethod: j['paymentMethod'] as String? ?? 'UPI',
        paymentStatus: j['paymentStatus'] as String? ?? 'PENDING',
        startOtp: j['startOtp'] as String? ?? '',
        createdAt: j['createdAt'] as String,
      );
}

class SubscriptionPlan {
  final String code;
  final String name;
  final String description;
  final double priceInr;
  final int durationDays;
  final double platformFeePercent;
  final List<String> features;

  const SubscriptionPlan({
    required this.code,
    required this.name,
    required this.description,
    required this.priceInr,
    required this.durationDays,
    required this.platformFeePercent,
    required this.features,
  });

  factory SubscriptionPlan.fromJson(Map<String, dynamic> j) =>
      SubscriptionPlan(
        code: j['code'] as String,
        name: j['name'] as String,
        description: j['description'] as String,
        priceInr: (j['priceInr'] as num).toDouble(),
        durationDays: (j['durationDays'] as num).toInt(),
        platformFeePercent: (j['platformFeePercent'] as num).toDouble(),
        features: ((j['features'] as List?) ?? []).cast<String>(),
      );
}

class WalletTransaction {
  final String id;
  final String txnType;
  final String direction;
  final double amount;
  final String description;
  final String status;
  final String createdAt;

  const WalletTransaction({
    required this.id,
    required this.txnType,
    required this.direction,
    required this.amount,
    required this.description,
    required this.status,
    required this.createdAt,
  });

  factory WalletTransaction.fromJson(Map<String, dynamic> j) =>
      WalletTransaction(
        id: j['id'] as String,
        txnType: j['txnType'] as String,
        direction: j['direction'] as String,
        amount: (j['amount'] as num).toDouble(),
        description: j['description'] as String,
        status: j['status'] as String,
        createdAt: j['createdAt'] as String,
      );
}
