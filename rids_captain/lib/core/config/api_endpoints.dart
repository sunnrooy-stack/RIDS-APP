class CaptainEndpoints {
  CaptainEndpoints._();

  // Health & Remote Config
  static const String remoteConfig = '/config/remote';

  // Driver Auth
  static const String sendOtp = '/driver/auth/send-otp';
  static const String verifyOtp = '/driver/auth/verify-otp';
  static const String refresh = '/driver/auth/refresh';
  static const String logout = '/driver/auth/logout';

  // Registration & Verification
  static const String register = '/driver/register';
  static const String profile = '/driver/profile';
  static const String documents = '/driver/documents';
  static const String sandboxVerify = '/driver/verification/sandbox-status';

  // Availability & GPS
  static const String availability = '/driver/availability';
  static const String location = '/driver/location';

  // Requests & Auto-Accept
  static const String requests = '/driver/requests';
  static String acceptRequest(String id) => '/driver/requests/$id/accept';
  static String rejectRequest(String id) => '/driver/requests/$id/reject';
  static const String autoAcceptPrefs = '/driver/auto-accept/preferences';

  // Trip Lifecycle
  static String tripArriving(String id) => '/driver/trips/$id/arriving';
  static String tripArrived(String id) => '/driver/trips/$id/arrived';
  static String tripStart(String id) => '/driver/trips/$id/start';
  static String tripInProgress(String id) => '/driver/trips/$id/in-progress';
  static String tripComplete(String id) => '/driver/trips/$id/complete';

  // Earnings, Wallet & Subscriptions
  static const String earnings = '/driver/earnings';
  static const String wallet = '/driver/wallet';
  static const String subscriptionPlans = '/subscriptions/plans';
  static const String subscribe = '/subscriptions/subscribe';
  static const String verifySubscription = '/subscriptions/verify';
  static const String subscriptionSandboxSign = '/subscriptions/sandbox-sign';

  // Safety, Support & Notifications
  static const String sos = '/driver/safety/sos';
  static const String supportTickets = '/driver/support/tickets';
  static const String notifications = '/driver/notifications';
  static String markNotificationRead(String id) => '/driver/notifications/$id/read';

  // India DPDP Privacy & Data Rights
  static const String privacyNotice = '/privacy/notice';
  static const String privacyDriverSummary = '/privacy/driver/summary';
  static const String privacyDriverConsents = '/privacy/driver/consents';
  static const String privacyDriverRequests = '/privacy/driver/requests';
  static const String privacyDriverExport = '/privacy/driver/export';
}
