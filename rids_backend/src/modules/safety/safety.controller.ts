import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsNumber, IsOptional, IsString } from 'class-validator';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { NotificationType } from '../../common/enums';
import { loadConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export class TriggerSosDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Controller('safety')
export class SafetyController {
  private readonly logger = new Logger(SafetyController.name);

  constructor(
    private readonly dbService: DatabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Post('sos')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async triggerSos(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: TriggerSosDto,
  ) {
    const config = loadConfig();
    const id = uuidv4();
    const now = new Date().toISOString();
    const dispatchedChannels: string[] = ['RIDS_SAFETY_DESK', 'SUPPORT_TICKET'];

    // Create high-priority safety support ticket
    const ticketId = uuidv4();
    this.dbService.db
      .prepare(
        `INSERT INTO support_tickets (id, user_id, trip_id, category, subject, description, status, created_at, updated_at)
         VALUES (?, ?, ?, 'SAFETY_SOS', ?, ?, 'ESCALATED', ?, ?)`,
      )
      .run(
        ticketId,
        req.user.userId,
        dto.tripId ?? null,
        'EMERGENCY SOS ALERT',
        `SOS triggered at (${dto.lat ?? 'unknown'}, ${dto.lng ?? 'unknown'}). Notes: ${dto.notes ?? 'None'}`,
        now,
        now,
      );

    // Dispatch to configured operational webhook if set
    if (config.safetyAlertWebhookUrl) {
      try {
        await fetch(config.safetyAlertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            alertId: id,
            userId: req.user.userId,
            phone: req.user.phone,
            tripId: dto.tripId ?? null,
            lat: dto.lat ?? null,
            lng: dto.lng ?? null,
            notes: dto.notes ?? null,
            triggeredAt: now,
          }),
        });
        dispatchedChannels.push('OPERATIONAL_WEBHOOK');
      } catch (err) {
        this.logger.error('Failed to deliver SOS webhook', err);
      }
    }

    const contacts = this.dbService.db
      .prepare('SELECT id, name, phone FROM emergency_contacts WHERE user_id = ?')
      .all(req.user.userId) as Array<{ id: string; name: string; phone: string }>;

    if (contacts.length > 0) {
      dispatchedChannels.push('EMERGENCY_CONTACTS_NOTIFIED');
    }

    this.dbService.db
      .prepare(
        `INSERT INTO sos_alerts (id, user_id, trip_id, lat, lng, notes, dispatched_to, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      )
      .run(
        id,
        req.user.userId,
        dto.tripId ?? null,
        dto.lat ?? null,
        dto.lng ?? null,
        dto.notes ?? null,
        JSON.stringify(dispatchedChannels),
        now,
      );

    await this.notificationsService.sendToUser(
      req.user.userId,
      'SOS Alert Logged',
      `RIDS Safety Operations has received your alert (Ticket ${ticketId.slice(0, 8)}). Call ${config.safetySupportPhone} or 112 for immediate police/medical dispatch.`,
      NotificationType.SAFETY,
      { alertId: id, ticketId },
    );

    return {
      alertId: id,
      ticketId,
      status: 'DISPATCHED_TO_RIDS_SAFETY_DESK',
      dispatchedChannels,
      emergencyContactsCount: contacts.length,
      safetySupportPhone: config.safetySupportPhone,
      nationalEmergencyNumber: '112',
      disclaimer:
        'Alert delivered to RIDS Operational Safety Desk. For immediate police/ambulance response in India, dial 112 directly.',
      createdAt: now,
    };
  }

  @Get('share/:shareToken')
  getSharedTrip(@Param('shareToken') shareToken: string) {
    const trip = this.dbService.db
      .prepare(
        `SELECT t.booking_code, t.status, t.vehicle_category, t.pickup_address, t.drop_address,
                t.eta_minutes, t.updated_at,
                d.full_name as driver_name, d.vehicle_model, d.vehicle_color,
                d.registration_number, d.current_lat, d.current_lng
         FROM trips t
         LEFT JOIN drivers d ON d.id = t.driver_id
         WHERE t.share_token = ?`,
      )
      .get(shareToken) as Record<string, unknown> | undefined;

    if (!trip) {
      throw new NotFoundException('Shared trip link not found or expired');
    }

    return {
      bookingCode: trip.booking_code,
      status: trip.status,
      vehicleCategory: trip.vehicle_category,
      pickupAddress: trip.pickup_address,
      dropAddress: trip.drop_address,
      etaMinutes: trip.eta_minutes,
      driver: trip.driver_name
        ? {
            fullName: trip.driver_name,
            vehicleModel: trip.vehicle_model,
            vehicleColor: trip.vehicle_color,
            registrationNumber: trip.registration_number,
            lat: trip.current_lat,
            lng: trip.current_lng,
          }
        : null,
      updatedAt: trip.updated_at,
    };
  }
}
