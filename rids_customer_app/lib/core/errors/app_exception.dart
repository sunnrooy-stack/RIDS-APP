import 'package:dio/dio.dart';

class AppException implements Exception {
  final String message;
  final int? statusCode;
  final bool isNetworkError;
  final bool isUnauthorized;

  const AppException({
    required this.message,
    this.statusCode,
    this.isNetworkError = false,
    this.isUnauthorized = false,
  });

  factory AppException.fromDio(DioException error) {
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.sendTimeout ||
        error.type == DioExceptionType.connectionError) {
      return const AppException(
        message: 'Unable to reach RIDS servers. Check your internet connection.',
        isNetworkError: true,
      );
    }

    final status = error.response?.statusCode;
    final data = error.response?.data;
    String msg = 'Something went wrong. Please try again.';
    if (data is Map<String, dynamic>) {
      final raw = data['message'];
      if (raw is List && raw.isNotEmpty) {
        msg = raw.first.toString();
      } else if (raw is String && raw.isNotEmpty) {
        msg = raw;
      }
    }

    return AppException(
      message: msg,
      statusCode: status,
      isUnauthorized: status == 401,
    );
  }

  @override
  String toString() => message;
}
