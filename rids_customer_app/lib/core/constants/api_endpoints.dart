class ApiEndpoints {
  ApiEndpoints._();

  // Health & Remote Config
  static const String remoteConfig = '/config/remote';

  // Auth
  static const String sendOtp = '/auth/send-otp';
  static const String verifyOtp = '/auth/verify-otp';
  static const String refreshToken = '/auth/refresh';
  static const String logout = '/auth/logout';

  // Customer & Profile
  static const String customerProfile = '/customer/profile';
  static const String savedPlaces = '/customer/saved-places';
  static String savedPlaceById(String id) => '/customer/saved-places/$id';
  static const String emergencyContacts = '/customer/emergency-contacts';
  static String emergencyContactById(String id) =>
      '/customer/emergency-contacts/$id';

  // Drivers
  static const String nearbyDrivers = '/drivers/nearby';

  // Trips / Booking
  static const String tripEstimate = '/trips/estimate';
  static const String trips = '/trips';
  static const String tripHistory = '/trips/history';
  static String tripById(String id) => '/trips/$id';
  static String cancelTrip(String id) => '/trips/$id/cancel';

  // Payments
  static const String createPayment = '/payments/create';
  static const String verifyPayment = '/payments/verify';
  static const String sandboxSign = '/payments/sandbox-sign';
  static const String paymentHistory = '/payments/history';
  static String paymentReceipt(String id) => '/payments/$id/receipt';

  // Offers
  static const String offers = '/offers';
  static const String applyOffer = '/offers/apply';

  // Ratings
  static const String ratings = '/ratings';

  // Safety
  static const String safetySos = '/safety/sos';
  static String sharedTrip(String token) => '/safety/share/$token';

  // Support
  static const String supportTickets = '/support/tickets';

  // Notifications
  static const String notifications = '/notifications';
  static String markNotificationRead(String id) => '/notifications/$id/read';
  static const String markAllNotificationsRead = '/notifications/read-all';

  // India DPDP Privacy & Data Rights
  static const String privacyNotice = '/privacy/notice';
  static const String privacyCustomerSummary = '/privacy/customer/summary';
  static const String privacyCustomerConsents = '/privacy/customer/consents';
  static const String privacyCustomerAgeCheck = '/privacy/customer/age-check';
  static const String privacyCustomerRequests = '/privacy/customer/requests';
  static const String privacyCustomerExport = '/privacy/customer/export';
}
