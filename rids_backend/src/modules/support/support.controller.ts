import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { DatabaseService } from '../../database/database.service';

export class CreateSupportTicketDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsString()
  @IsNotEmpty()
  subject!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;
}

@Controller('support/tickets')
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(private readonly dbService: DatabaseService) {}

  @Post()
  create(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: CreateSupportTicketDto,
  ) {
    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO support_tickets (id, user_id, trip_id, category, subject, description, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
      )
      .run(
        id,
        req.user.userId,
        dto.tripId ?? null,
        dto.category.trim(),
        dto.subject.trim(),
        dto.description.trim(),
        now,
        now,
      );

    return {
      id,
      tripId: dto.tripId ?? null,
      category: dto.category.trim(),
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      status: 'OPEN',
      createdAt: now,
      updatedAt: now,
    };
  }

  @Get()
  list(@Req() req: { user: AuthenticatedUser }) {
    const rows = this.dbService.db
      .prepare(
        `SELECT id, trip_id, category, subject, description, status, created_at, updated_at
         FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      )
      .all(req.user.userId) as Array<Record<string, unknown>>;

    return {
      tickets: rows.map((r) => ({
        id: r.id,
        tripId: r.trip_id,
        category: r.category,
        subject: r.subject,
        description: r.description,
        status: r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    };
  }
}
