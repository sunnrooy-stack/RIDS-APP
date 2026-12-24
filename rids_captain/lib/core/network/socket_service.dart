import 'dart:async';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config/app_config.dart';
import '../security/token_storage.dart';

enum CaptainSocketState { disconnected, connecting, connected }

class CaptainSocketService {
  final CaptainTokenStorage tokenStorage;
  io.Socket? _socket;

  final _connController = StreamController<CaptainSocketState>.broadcast();
  final _dispatchController = StreamController<Map<String, dynamic>>.broadcast();
  final _autoAssignedController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _tripStatusController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _chatController = StreamController<Map<String, dynamic>>.broadcast();
  final _configUpdatedController =
      StreamController<Map<String, dynamic>>.broadcast();

  Stream<CaptainSocketState> get connectionStream => _connController.stream;
  Stream<Map<String, dynamic>> get dispatchStream => _dispatchController.stream;
  Stream<Map<String, dynamic>> get autoAssignedStream =>
      _autoAssignedController.stream;
  Stream<Map<String, dynamic>> get tripStatusStream =>
      _tripStatusController.stream;
  Stream<Map<String, dynamic>> get chatStream => _chatController.stream;
  Stream<Map<String, dynamic>> get configUpdatedStream =>
      _configUpdatedController.stream;

  CaptainSocketState currentState = CaptainSocketState.disconnected;

  CaptainSocketService({required this.tokenStorage});

  Future<void> connect() async {
    if (_socket?.connected == true) return;
    final token = await tokenStorage.getAccessToken();
    if (token == null || token.isEmpty) return;

    _setState(CaptainSocketState.connecting);
    _socket?.dispose();
    _socket = io.io(
      AppConfig.wsUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .enableReconnection()
          .setReconnectionDelay(2000)
          .build(),
    );

    _socket!.onConnect((_) => _setState(CaptainSocketState.connected));
    _socket!.onDisconnect((_) => _setState(CaptainSocketState.disconnected));
    _socket!.onConnectError((_) => _setState(CaptainSocketState.disconnected));

    _socket!.on('dispatch:new_trip', (data) {
      if (data is Map) {
        _dispatchController.add(Map<String, dynamic>.from(data));
      }
    });
    _socket!.on('driver:auto_assigned', (data) {
      if (data is Map) {
        _autoAssignedController.add(Map<String, dynamic>.from(data));
      }
    });
    _socket!.on('trip:status_updated', (data) {
      if (data is Map) {
        _tripStatusController.add(Map<String, dynamic>.from(data));
      }
    });
    _socket!.on('trip:chat_message', (data) {
      if (data is Map) {
        _chatController.add(Map<String, dynamic>.from(data));
      }
    });
    _socket!.on('config:updated', (data) {
      if (data is Map) {
        _configUpdatedController.add(Map<String, dynamic>.from(data));
      }
    });
  }

  void subscribeToTrip(String tripId) {
    _socket?.emit('trip:subscribe', {'tripId': tripId});
  }

  void sendChatMessage(String tripId, String message) {
    _socket?.emit('trip:chat_send', {'tripId': tripId, 'message': message});
  }

  void disconnect() {
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
    _setState(CaptainSocketState.disconnected);
  }

  void _setState(CaptainSocketState s) {
    currentState = s;
    _connController.add(s);
  }

  void dispose() {
    disconnect();
    _connController.close();
    _dispatchController.close();
    _autoAssignedController.close();
    _tripStatusController.close();
    _chatController.close();
    _configUpdatedController.close();
  }
}
