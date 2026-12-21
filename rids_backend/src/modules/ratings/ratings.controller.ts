import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  NotFoundException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { TripStatus } from '../../common/enums';
import { DatabaseService } from '../../database/database.service';

export class CreateRatingDto {
  @IsString()
  @IsNotEmpty()
  tripId!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  feedbackTags?: string[];

  @IsOptional()
  @IsString()
  reviewText?: string;

  @IsOptional()
  @IsString()
  safetyFeedback?: string;
}

@Controller('ratings')
@UseGuards(JwtAuthGuard)
export class RatingsController {
  constructor(private readonly dbService: DatabaseService) {}

  @Post()
  submit(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateRatingDto) {
    const trip = this.dbService.db
      .prepare('SELECT id, customer_id, driver_id, status FROM trips WHERE id = ?')
      .get(dto.tripId) as
      | {
          id: string;
          customer_id: string;
          driver_id: string | null;
          status: string;
        }
      | undefined;

    if (!trip) throw new NotFoundException('Trip not found');
    if (trip.customer_id !== req.user.userId) {
      throw new ForbiddenException('Access denied');
    }
    if (trip.status !== TripStatus.TRIP_COMPLETED) {
      throw new BadRequestException(
        'Ratings can only be submitted after trip completion',
      );
    }

    const existing = this.dbService.db
      .prepare('SELECT id FROM ratings WHERE trip_id = ?')
      .get(dto.tripId) as { id: string } | undefined;
    if (existing) {
      throw new ConflictException('Rating already submitted for this trip');
    }

    const id = uuidv4();
    const now = new Date().toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO ratings (id, trip_id, user_id, driver_id, stars, feedback_tags, review_text, safety_feedback, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        dto.tripId,
        req.user.userId,
        trip.driver_id,
        dto.stars,
        dto.feedbackTags ? JSON.stringify(dto.feedbackTags) : null,
        dto.reviewText?.trim() ?? null,
        dto.safetyFeedback?.trim() ?? null,
        now,
      );

    if (trip.driver_id) {
      const driver = this.dbService.db
        .prepare('SELECT rating, rating_count FROM drivers WHERE id = ?')
        .get(trip.driver_id) as
        | { rating: number; rating_count: number }
        | undefined;
      if (driver) {
        const totalScore = driver.rating * driver.rating_count + dto.stars;
        const newCount = driver.rating_count + 1;
        const newAvg = Math.round((totalScore / newCount) * 100) / 100;
        this.dbService.db
          .prepare(
            'UPDATE drivers SET rating = ?, rating_count = ?, updated_at = ? WHERE id = ?',
          )
          .run(newAvg, newCount, now, trip.driver_id);
      }
    }

    return {
      id,
      tripId: dto.tripId,
      stars: dto.stars,
      feedbackTags: dto.feedbackTags ?? [],
      reviewText: dto.reviewText?.trim() ?? null,
      safetyFeedback: dto.safetyFeedback?.trim() ?? null,
      createdAt: now,
    };
  }
}
