import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../database/database.service';
import { loadConfig } from '../config/env';
import {
  constantTimeEqual,
  resolveCorsOriginConfig,
} from '../common/security.util';

@WebSocketGateway({
  cors: { origin: resolveCorsOriginConfig() },
  namespace: '/ws',
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly dbService: DatabaseService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers?.authorization as string | undefined)?.replace(
          /^Bearer\s+/i,
          '',
        );
      const driverKey = client.handshake.headers?.['x-driver-api-key'] as
        | string
        | undefined;
      const config = loadConfig();

      if (driverKey && constantTimeEqual(driverKey, config.driverApiKey)) {
        client.data.role = 'driver';
        client.join('drivers:dispatch');
        this.logger.debug(`Driver client connected: ${client.id}`);
        return;
      }

      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        sid: string;
        role?: string;
        scope?: string;
      }>(token, { secret: config.jwtSecret });

      if (payload.scope === 'ADMIN') {
        const aSession = this.dbService.db
          .prepare('SELECT revoked FROM admin_sessions WHERE id = ?')
          .get(payload.sid) as { revoked: number } | undefined;
        if (!aSession || aSession.revoked === 1) {
          client.disconnect(true);
          return;
        }
        client.data.adminId = payload.sub;
        client.data.role = 'admin';
        client.join('admin:monitoring');
        return;
      }

      if (payload.role === 'DRIVER') {
        const dSession = this.dbService.db
          .prepare('SELECT revoked FROM driver_sessions WHERE id = ?')
          .get(payload.sid) as { revoked: number } | undefined;
        if (!dSession || dSession.revoked === 1) {
          client.disconnect(true);
          return;
        }
        client.data.driverId = payload.sub;
        client.data.role = 'driver';
        client.join('drivers:dispatch');
        client.join(`driver:${payload.sub}`);
        this.logger.debug(`Driver connected via JWT: ${payload.sub}`);
        return;
      }

      const session = this.dbService.db
        .prepare('SELECT revoked FROM sessions WHERE id = ?')
        .get(payload.sid) as { revoked: number } | undefined;
      if (!session || session.revoked === 1) {
        client.disconnect(true);
        return;
      }

      client.data.userId = payload.sub;
      client.data.role = 'customer';
      client.join(`user:${payload.sub}`);
      this.logger.debug(`Customer connected: ${payload.sub}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage('trip:subscribe')
  handleTripSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { tripId: string },
  ): { ok: boolean; tripId: string } {
    if (!payload?.tripId) {
      return { ok: false, tripId: '' };
    }
    const trip = this.dbService.db
      .prepare('SELECT id, customer_id FROM trips WHERE id = ?')
      .get(payload.tripId) as { id: string; customer_id: string } | undefined;

    if (
      !trip ||
      (client.data.role === 'customer' &&
        trip.customer_id !== client.data.userId)
    ) {
      return { ok: false, tripId: payload.tripId };
    }

    client.join(`trip:${payload.tripId}`);
    return { ok: true, tripId: payload.tripId };
  }

  @SubscribeMessage('trip:unsubscribe')
  handleTripUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { tripId: string },
  ): { ok: boolean } {
    if (payload?.tripId) {
      client.leave(`trip:${payload.tripId}`);
    }
    return { ok: true };
  }

  @SubscribeMessage('trip:chat_send')
  handleChatSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { tripId: string; message: string },
  ): { ok: boolean; messageId?: string } {
    if (!payload?.tripId || !payload?.message?.trim()) {
      return { ok: false };
    }
    const trip = this.dbService.db
      .prepare('SELECT id, customer_id, driver_id FROM trips WHERE id = ?')
      .get(payload.tripId) as
      | { id: string; customer_id: string; driver_id: string | null }
      | undefined;

    if (!trip) {
      return { ok: false };
    }
    if (
      client.data.role === 'customer' &&
      trip.customer_id !== client.data.userId
    ) {
      return { ok: false };
    }

    const msgId = uuidv4();
    const now = new Date().toISOString();
    const senderRole = client.data.role === 'driver' ? 'DRIVER' : 'CUSTOMER';
    const senderId =
      senderRole === 'CUSTOMER'
        ? (client.data.userId as string)
        : (trip.driver_id ?? 'driver');

    this.dbService.db
      .prepare(
        `INSERT INTO trip_messages (id, trip_id, sender_role, sender_id, message, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(msgId, trip.id, senderRole, senderId, payload.message.trim(), now);

    this.server.to(`trip:${trip.id}`).emit('trip:chat_message', {
      id: msgId,
      tripId: trip.id,
      senderRole,
      senderId,
      message: payload.message.trim(),
      createdAt: now,
    });
    return { ok: true, messageId: msgId };
  }

  emitTripUpdated(tripId: string, customerId: string, payload: unknown): void {
    this.server?.to(`trip:${tripId}`).emit('trip:status_updated', payload);
    this.server?.to(`user:${customerId}`).emit('trip:status_updated', payload);
    this.server?.to('admin:monitoring').emit('trip:status_updated', payload);
  }

  emitDriverAssigned(
    tripId: string,
    customerId: string,
    payload: unknown,
  ): void {
    this.server?.to(`trip:${tripId}`).emit('trip:driver_assigned', payload);
    this.server?.to(`user:${customerId}`).emit('trip:driver_assigned', payload);
  }

  emitDriverLocation(
    tripId: string | null,
    driverPayload: {
      driverId: string;
      lat: number;
      lng: number;
      heading: number;
      accuracy?: number | null;
      speed?: number | null;
      etaMinutes?: number | null;
      recordedAt?: string | null;
      updatedAt: string;
    },
    adminPayload?: {
      driverId: string;
      fullName: string;
      vehicleCategory: string;
      vehicleModel?: string | null;
      registrationNumber?: string | null;
      workingCity?: string | null;
      isOnline: boolean;
      isAvailable: boolean;
      lat: number | null;
      lng: number | null;
      heading: number;
      accuracy?: number | null;
      speed?: number | null;
      activeTripId?: string | null;
      etaMinutes?: number | null;
      locationRecordedAt?: string | null;
      lastLocationAt: string | null;
    },
  ): void {
    // Only send live trip coordinates to authorized subscribers of that specific trip.
    if (tripId) {
      this.server
        ?.to(`trip:${tripId}`)
        .emit('driver:location_updated', driverPayload);
    }
    // Only send fleet-wide live location updates to authenticated admin:monitoring sockets.
    this.server
      ?.to('admin:monitoring')
      .emit('driver:nearby_update', adminPayload ?? driverPayload);
    if (adminPayload) {
      this.server
        ?.to('admin:monitoring')
        .emit('admin:driver_location_updated', adminPayload);
    }
  }

  emitAdminDriverLocation(adminPayload: {
    driverId: string;
    fullName: string;
    vehicleCategory: string;
    vehicleModel?: string | null;
    registrationNumber?: string | null;
    workingCity?: string | null;
    isOnline: boolean;
    isAvailable: boolean;
    lat: number | null;
    lng: number | null;
    heading: number;
    accuracy?: number | null;
    speed?: number | null;
    activeTripId?: string | null;
    etaMinutes?: number | null;
    locationRecordedAt?: string | null;
    lastLocationAt: string | null;
  }): void {
    this.server
      ?.to('admin:monitoring')
      .emit('admin:driver_location_updated', adminPayload);
    this.server
      ?.to('admin:monitoring')
      .emit('driver:nearby_update', adminPayload);
  }

  emitRemoteConfigUpdated(payload: { version: string; updatedAt: string }): void {
    this.server?.emit('config:updated', payload);
  }

  emitDispatchRequest(payload: unknown): void {
    this.server?.to('drivers:dispatch').emit('dispatch:new_trip', payload);
  }

  emitDriverAutoAssigned(driverId: string, payload: unknown): void {
    this.server?.to(`driver:${driverId}`).emit('driver:auto_assigned', payload);
  }

  emitDriverTripUpdated(driverId: string, payload: unknown): void {
    this.server?.to(`driver:${driverId}`).emit('trip:status_updated', payload);
  }
}
