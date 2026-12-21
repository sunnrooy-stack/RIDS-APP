import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';
import { resolveCorsOriginConfig } from '../../common/security.util';
import { GpsIngestionService } from './gps-ingestion.service';

@WebSocketGateway({
  namespace: '/ws/gps',
  cors: { origin: resolveCorsOriginConfig() },
})
export class CaptainGpsGateway {
  @WebSocketServer()
  server!: Server;

  private readonly cfg = loadCaptainPlatformConfig();

  constructor(
    private readonly jwt: JwtService,
    private readonly gpsIngestion: GpsIngestionService,
  ) {}

  @SubscribeMessage('captain:gps_ping')
  async handleGpsPing(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      city: string;
      lng: number;
      lat: number;
      speedKmh?: number;
      deviceUuid?: string;
      activeTripUuid?: string;
    },
  ) {
    const token =
      (client.handshake?.auth?.token as string) ||
      (client.handshake?.headers?.authorization as string)?.replace(/^Bearer\s+/i, '');

    if (!token) return { ok: false, error: 'Unauthorized WebSocket token' };

    let claims: Record<string, unknown>;
    try {
      claims = this.jwt.verify(token, { secret: this.cfg.jwtSecret });
    } catch {
      return { ok: false, error: 'Invalid token' };
    }

    if (claims.scope !== 'CAPTAIN_DB') return { ok: false, error: 'Forbidden scope' };

    const res = await this.gpsIngestion.ingestPing({
      captainUuid: String(claims.actorUuid ?? claims.sub),
      deviceUuid: payload.deviceUuid,
      city: payload.city,
      lng: Number(payload.lng),
      lat: Number(payload.lat),
      speedKmh: payload.speedKmh,
      activeTripUuid: payload.activeTripUuid,
    });

    return { ok: true, ...res };
  }
}
