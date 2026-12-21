import 'dart:async';
import 'package:dio/dio.dart';
import '../config/api_endpoints.dart';
import '../config/app_config.dart';
import '../security/token_storage.dart';

class CaptainException implements Exception {
  final String message;
  final int? statusCode;
  final bool isNetworkError;

  const CaptainException({
    required this.message,
    this.statusCode,
    this.isNetworkError = false,
  });

  factory CaptainException.fromDio(DioException e) {
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return const CaptainException(
        message: 'Network unreachable. Check your internet connection.',
        isNetworkError: true,
      );
    }
    final status = e.response?.statusCode;
    final data = e.response?.data;
    String msg = 'Request failed. Please try again.';
    if (data is Map<String, dynamic>) {
      final raw = data['message'];
      if (raw is List && raw.isNotEmpty) {
        msg = raw.first.toString();
      } else if (raw is String && raw.isNotEmpty) {
        msg = raw;
      }
    }
    return CaptainException(message: msg, statusCode: status);
  }

  @override
  String toString() => message;
}

class CaptainApiClient {
  late final Dio dio;
  final CaptainTokenStorage tokenStorage;
  final void Function()? onSessionExpired;
  Completer<bool>? _refreshCompleter;

  CaptainApiClient({
    required this.tokenStorage,
    this.onSessionExpired,
    Dio? customDio,
  }) {
    dio = customDio ??
        Dio(
          BaseOptions(
            baseUrl: AppConfig.apiBaseUrl,
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 20),
            headers: {'Content-Type': 'application/json'},
          ),
        );

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await tokenStorage.getAccessToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final status = error.response?.statusCode;
          final path = error.requestOptions.path;
          final isAuth = path.contains('/driver/auth/');
          if (status == 401 &&
              !isAuth &&
              error.requestOptions.extra['_retried'] != true) {
            final ok = await _refresh();
            if (ok) {
              error.requestOptions.extra['_retried'] = true;
              final newToken = await tokenStorage.getAccessToken();
              error.requestOptions.headers['Authorization'] =
                  'Bearer $newToken';
              try {
                final res = await dio.fetch(error.requestOptions);
                return handler.resolve(res);
              } catch (retryErr) {
                return handler.next(
                  retryErr is DioException ? retryErr : error,
                );
              }
            } else {
              await tokenStorage.clearTokens();
              onSessionExpired?.call();
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  Future<bool> _refresh() async {
    if (_refreshCompleter != null) return _refreshCompleter!.future;
    _refreshCompleter = Completer<bool>();
    try {
      final refresh = await tokenStorage.getRefreshToken();
      if (refresh == null || refresh.isEmpty) {
        _refreshCompleter!.complete(false);
        return false;
      }
      final res = await dio.post(
        CaptainEndpoints.refresh,
        data: {'refreshToken': refresh},
      );
      final data = res.data as Map<String, dynamic>;
      await tokenStorage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      _refreshCompleter!.complete(true);
      return true;
    } catch (_) {
      _refreshCompleter!.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }

  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, dynamic>? queryParameters,
  }) async {
    try {
      final res = await dio.get(path, queryParameters: queryParameters);
      return res.data is Map<String, dynamic>
          ? res.data as Map<String, dynamic>
          : {'data': res.data};
    } on DioException catch (e) {
      throw CaptainException.fromDio(e);
    }
  }

  Future<Map<String, dynamic>> post(String path, {dynamic data}) async {
    try {
      final res = await dio.post(path, data: data);
      return res.data is Map<String, dynamic>
          ? res.data as Map<String, dynamic>
          : {'data': res.data};
    } on DioException catch (e) {
      throw CaptainException.fromDio(e);
    }
  }

  Future<Map<String, dynamic>> patch(String path, {dynamic data}) async {
    try {
      final res = await dio.patch(path, data: data);
      return res.data is Map<String, dynamic>
          ? res.data as Map<String, dynamic>
          : {'data': res.data};
    } on DioException catch (e) {
      throw CaptainException.fromDio(e);
    }
  }
}
