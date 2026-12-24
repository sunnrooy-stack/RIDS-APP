import 'dart:async';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config/app_config.dart';
import 'token_storage.dart';

enum SocketConnectionState { disconnected, connecting, connected }

class SocketService {
  final TokenStorage tokenStorage;
  io.Socket? _socket;

  final _connectionController =
      StreamController<SocketConnectionState>.broadcast();
  final _tripStatusController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _driverAssignedController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _driverLocationController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _chatMessageController =
      StreamController<Map<String, dynamic>>.broadcast();
  final _configUpdatedController =
      StreamController<Map<String, dynamic>>.broadcast();

  Stream<SocketConnectionState> get connectionStream =>
      _connectionController.stream;
  Stream<Map<String, dynamic>> get tripStatusStream =>
      _tripStatusController.stream;
  Stream<Map<String, dynamic>> get driverAssignedStream =>
      _driverAssignedController.stream;
  Stream<Map<String, dynamic>> get driverLocationStream =>
      _driverLocationController.stream;
  Stream<Map<String, dynamic>> get chatMessageStream =>
      _chatMessageController.stream;
  Stream<Map<String, dynamic>> get configUpdatedStream =>
      _configUpdatedController.stream;

  SocketConnectionState currentState = SocketConnectionState.disconnected;

  SocketService({required this.tokenStorage});

  Future<void> connect() async {
    if (_socket?.connected == true) return;
    final token = await tokenStorage.getAccessToken();
    if (token == null || token.isEmpty) return;

    _setState(SocketConnectionState.connecting);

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

    _socket!.onConnect((_) => _setState(SocketConnectionState.connected));
    _socket!.onDisconnect((_) => _setState(SocketConnectionState.disconnected));
    _socket!.onConnectError((_) => _setState(SocketConnectionState.disconnected));

    _socket!.on('trip:status_updated', (data) {
      if (data is Map) {
        _tripStatusController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('trip:driver_assigned', (data) {
      if (data is Map) {
        _driverAssignedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('driver:location_updated', (data) {
      if (data is Map) {
        _driverLocationController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('trip:chat_message', (data) {
      if (data is Map) {
        _chatMessageController.add(Map<String, dynamic>.from(data));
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

  void unsubscribeFromTrip(String tripId) {
    _socket?.emit('trip:unsubscribe', {'tripId': tripId});
  }

  void sendChatMessage(String tripId, String message) {
    _socket?.emit('trip:chat_send', {'tripId': tripId, 'message': message});
  }

  void disconnect() {
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
    _setState(SocketConnectionState.disconnected);
  }

  void _setState(SocketConnectionState state) {
    currentState = state;
    _connectionController.add(state);
  }

  void dispose() {
    disconnect();
    _connectionController.close();
    _tripStatusController.close();
    _driverAssignedController.close();
    _driverLocationController.close();
    _chatMessageController.close();
    _configUpdatedController.close();
  }
}
