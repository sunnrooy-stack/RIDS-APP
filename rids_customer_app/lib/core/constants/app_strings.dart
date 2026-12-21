class RidsStrings {
  RidsStrings._();

  static const List<SupportedLanguage> supportedLanguages = [
    SupportedLanguage(code: 'en', name: 'English', nativeName: 'English'),
    SupportedLanguage(code: 'hi', name: 'Hindi', nativeName: 'हिन्दी'),
  ];

  static String t(String langCode, String key) {
    final map = _translations[langCode] ?? _translations['en']!;
    return map[key] ?? _translations['en']![key] ?? key;
  }

  static const Map<String, Map<String, String>> _translations = {
    'en': {
      'appName': 'RIDS',
      'tagline': 'YOUR CITY. YOUR RIDE. YOUR FREEDOM.',
      'brandMotto': 'RIDE SMARTER. TRAVEL BETTER.',
      'hello': 'Hello',
      'whereAreYouGoing': 'Where are you going?',
      'pickupLocation': 'Pickup location',
      'dropLocation': 'Drop destination',
      'chooseDestination': 'Choose Destination',
      'home': 'Home',
      'work': 'Work',
      'recent': 'Recent',
      'myRides': 'My Rides',
      'offers': 'Offers',
      'account': 'Account',
      'bookRide': 'BOOK RIDE',
      'selectRide': 'Select Ride',
      'findingDriver': 'Finding your RIDS driver...',
      'cancelBooking': 'Cancel Booking',
      'safetyCenter': 'Safety Center',
      'emergencySos': 'Emergency SOS',
      'shareLiveTrip': 'Share Live Trip',
      'language': 'Language',
      'logout': 'Logout',
      'next': 'Next',
      'skip': 'Skip',
      'getStarted': 'Get Started',
      'onboard1Title': 'Book Your Ride',
      'onboard1Body': 'Find convenient Bike, Auto and Cab rides.',
      'onboard2Title': 'Track Your Driver',
      'onboard2Body': "See your driver's live location.",
      'onboard3Title': 'Travel Safely',
      'onboard3Body':
          'Enjoy verified-driver workflows and trip safety features.',
      'sendOtp': 'Send OTP',
      'verifyOtp': 'Verify & Continue',
      'retry': 'Retry',
      'noInternet': 'No internet connection. Reconnecting...',
    },
    'hi': {
      'appName': 'RIDS',
      'tagline': 'आपका शहर. आपकी सवारी. आपकी आज़ादी.',
      'brandMotto': 'स्मार्ट सवारी. बेहतर सफर.',
      'hello': 'नमस्ते',
      'whereAreYouGoing': 'आप कहाँ जा रहे हैं?',
      'pickupLocation': 'पिकअप स्थान',
      'dropLocation': 'गंतव्य स्थान',
      'chooseDestination': 'गंतव्य चुनें',
      'home': 'घर',
      'work': 'ऑफिस',
      'recent': 'हाल के स्थान',
      'myRides': 'मेरी सवारी',
      'offers': 'ऑफ़र',
      'account': 'खाता',
      'bookRide': 'राइड बुक करें',
      'selectRide': 'वाहन चुनें',
      'findingDriver': 'आपके लिए RIDS ड्राइवर खोजा जा रहा है...',
      'cancelBooking': 'बुकिंग रद्द करें',
      'safetyCenter': 'सुरक्षा केंद्र',
      'emergencySos': 'आपातकालीन SOS',
      'shareLiveTrip': 'लाइव यात्रा साझा करें',
      'language': 'भाषा',
      'logout': 'लॉग आउट',
      'next': 'आगे',
      'skip': 'छोड़ें',
      'getStarted': 'शुरू करें',
      'onboard1Title': 'अपनी सवारी बुक करें',
      'onboard1Body': 'बाइक, ऑटो और कैब की सुविधाजनक राइड पाएं।',
      'onboard2Title': 'अपने ड्राइवर को ट्रैक करें',
      'onboard2Body': 'अपने ड्राइवर की लाइव लोकेशन देखें।',
      'onboard3Title': 'सुरक्षित यात्रा करें',
      'onboard3Body':
          'सत्यापित ड्राइवर और यात्रा सुरक्षा सुविधाओं का आनंद लें।',
      'sendOtp': 'OTP भेजें',
      'verifyOtp': 'सत्यापित करें और आगे बढ़ें',
      'retry': 'पुनः प्रयास करें',
      'noInternet': 'इंटरनेट कनेक्शन नहीं है। पुनः जुड़ रहा है...',
    },
  };
}

class SupportedLanguage {
  final String code;
  final String name;
  final String nativeName;

  const SupportedLanguage({
    required this.code,
    required this.name,
    required this.nativeName,
  });
}
