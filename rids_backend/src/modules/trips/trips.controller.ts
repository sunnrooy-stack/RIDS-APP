import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  DriverApiGuard,
  JwtAuthGuard,
} from '../../common/auth.guard';
import {
  CancelTripDto,
  CreateTripDto,
  DriverAcceptTripDto,
  DriverUpdateTripStatusDto,
  EstimateTripDto,
} from './trips.dto';
import { TripsService } from './trips.service';

@Controller()
export class TripsController {
  constructor(private readonly tripsService: TripsService) {}

  @Post('trips/estimate')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  estimate(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: EstimateTripDto,
  ) {
    return this.tripsService.estimate(req.user.userId, dto);
  }

  @Post('trips')
  @UseGuards(JwtAuthGuard)
  create(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateTripDto) {
    return this.tripsService.createTrip(req.user.userId, dto);
  }

  @Get('trips/history')
  @UseGuards(JwtAuthGuard)
  history(
    @Req() req: { user: AuthenticatedUser },
    @Query('tab') tab?: string,
  ) {
    return this.tripsService.getTripHistory(req.user.userId, tab);
  }

  @Get('trips/:id')
  @UseGuards(JwtAuthGuard)
  getOne(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.tripsService.getTripById(req.user.userId, id);
  }

  @Post('trips/:id/cancel')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  cancel(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: CancelTripDto,
  ) {
    return this.tripsService.cancelTrip(req.user.userId, id, dto.reason);
  }

  // RIDS Driver App Dispatch & State Transitions
  @Post('driver/trips/:id/accept')
  @UseGuards(DriverApiGuard)
  @HttpCode(HttpStatus.OK)
  driverAccept(@Param('id') id: string, @Body() dto: DriverAcceptTripDto) {
    return this.tripsService.driverAcceptTrip(id, dto.driverId);
  }

  @Post('driver/trips/:id/status')
  @UseGuards(DriverApiGuard)
  @HttpCode(HttpStatus.OK)
  driverStatus(
    @Param('id') id: string,
    @Body() dto: DriverUpdateTripStatusDto,
  ) {
    return this.tripsService.driverTransitionStatus(
      id,
      dto.driverId,
      dto.status,
      dto.startOtp,
    );
  }
}
