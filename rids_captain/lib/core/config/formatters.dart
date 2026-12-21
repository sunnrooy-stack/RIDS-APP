import 'package:intl/intl.dart';

class CaptainFormatters {
  CaptainFormatters._();

  static final _inr = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 0,
  );

  static final _inrDec = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 2,
  );

  static String inr(num val, {bool decimals = false}) {
    if (decimals && val % 1 != 0) return _inrDec.format(val);
    return _inr.format(val.round());
  }

  static String distance(num km) {
    if (km < 1) return '${(km * 1000).round()} m';
    return '${km.toStringAsFixed(1)} km';
  }

  static String dateTime(String iso) {
    try {
      return DateFormat('dd MMM yyyy, hh:mm a')
          .format(DateTime.parse(iso).toLocal());
    } catch (_) {
      return iso;
    }
  }
}
