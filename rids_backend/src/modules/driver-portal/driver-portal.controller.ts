import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedDriver,
  DriverJwtAuthGuard,
  DriverJwtOrKeyGuard,
} from '../../common/auth.guard';
import { TripStatus } from '../../common/enums';
import { loadConfig } from '../../config/env';
import {
  AutoAcceptPrefsDto,
  DriverAvailabilityDto,
  DriverDocumentInputDto,
  DriverLocationPingDto,
  DriverOnboardingDto,
  DriverSosDto,
  DriverSupportTicketDto,
  RejectRequestDto,
  StartTripDto,
  UpdateDriverProfileDto,
} from './driver-portal.dto';
import { DriverPortalService } from './driver-portal.service';

@Controller('driver')
export class DriverPortalController {
  constructor(private readonly portalService: DriverPortalService) {}

  @Post('register')
  @UseGuards(DriverJwtOrKeyGuard)
  register(
    @Req() req: { driver?: AuthenticatedDriver },
    @Body() dto: DriverOnboardingDto,
  ) {
    return this.portalService.registerOrComplete(
      req.driver?.driverId ?? null,
      dto,
    );
  }

  @Get('profile')
  @UseGuards(DriverJwtAuthGuard)
  getProfile(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.getFullProfile(req.driver.driverId);
  }

  @Patch('profile')
  @UseGuards(DriverJwtAuthGuard)
  updateProfile(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: UpdateDriverProfileDto,
  ) {
    return this.portalService.updateProfile(req.driver.driverId, dto);
  }

  @Post('documents')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  uploadDocuments(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() body: { documents: DriverDocumentInputDto[] },
  ) {
    return this.portalService.upsertDocuments(
      req.driver.driverId,
      body.documents ?? [],
    );
  }

  @Post('verification/sandbox-status')
  @UseGuards(DriverJwtOrKeyGuard)
  @HttpCode(HttpStatus.OK)
  sandboxVerify(
    @Req() req: { driver?: AuthenticatedDriver },
    @Body()
    body: {
      driverId?: string;
      status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
      notes?: string;
    },
  ) {
    const config = loadConfig();
    if (config.nodeEnv === 'production' && req.driver) {
      throw new ForbiddenException(
        'Self-verification is not permitted in production',
      );
    }
    const targetId = body.driverId ?? req.driver?.driverId;
    if (!targetId) {
      throw new ForbiddenException('Missing target driverId');
    }
    return this.portalService.setVerificationStatus(
      targetId,
      body.status,
      body.notes,
    );
  }

  @Post('availability')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  setAvailability(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: DriverAvailabilityDto,
  ) {
    return this.portalService.setAvailability(req.driver.driverId, dto);
  }

  @Post('location')
  @UseGuards(DriverJwtOrKeyGuard)
  pingLocation(
    @Req() req: { driver?: AuthenticatedDriver },
    @Body() dto: DriverLocationPingDto,
  ) {
    return this.portalService.pingLocation(req.driver?.driverId ?? null, dto);
  }

  @Get('requests')
  @UseGuards(DriverJwtAuthGuard)
  getRequests(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.getRequestsAndHistory(req.driver.driverId);
  }

  @Post('requests/:id/accept')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  acceptRequest(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
  ) {
    return this.portalService.acceptRequest(req.driver.driverId, tripId);
  }

  @Post('requests/:id/reject')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  rejectRequest(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
    @Body() dto: RejectRequestDto,
  ) {
    return this.portalService.rejectRequest(
      req.driver.driverId,
      tripId,
      dto.reason,
    );
  }

  @Get('auto-accept/preferences')
  @UseGuards(DriverJwtAuthGuard)
  getAutoAccept(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.getAutoAcceptPreferences(req.driver.driverId);
  }

  @Post('auto-accept/preferences')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  setAutoAccept(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: AutoAcceptPrefsDto,
  ) {
    return this.portalService.updateAutoAcceptPreferences(
      req.driver.driverId,
      dto,
    );
  }

  @Post('trips/:id/arriving')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  markArriving(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
  ) {
    return this.portalService.transitionDriverTrip(
      req.driver.driverId,
      tripId,
      TripStatus.DRIVER_ARRIVING,
    );
  }

  @Post('trips/:id/arrived')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  markArrived(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
  ) {
    return this.portalService.transitionDriverTrip(
      req.driver.driverId,
      tripId,
      TripStatus.DRIVER_REACHED_PICKUP,
    );
  }

  @Post('trips/:id/start')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  startTrip(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
    @Body() dto: StartTripDto,
  ) {
    return this.portalService.transitionDriverTrip(
      req.driver.driverId,
      tripId,
      TripStatus.TRIP_STARTED,
      dto.startOtp,
    );
  }

  @Post('trips/:id/in-progress')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  inProgressTrip(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
  ) {
    return this.portalService.transitionDriverTrip(
      req.driver.driverId,
      tripId,
      TripStatus.TRIP_IN_PROGRESS,
    );
  }

  @Post('trips/:id/complete')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  completeTrip(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') tripId: string,
  ) {
    return this.portalService.transitionDriverTrip(
      req.driver.driverId,
      tripId,
      TripStatus.TRIP_COMPLETED,
    );
  }

  @Get('earnings')
  @UseGuards(DriverJwtAuthGuard)
  getEarnings(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.getEarnings(req.driver.driverId);
  }

  @Get('wallet')
  @UseGuards(DriverJwtAuthGuard)
  getWallet(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.getWallet(req.driver.driverId);
  }

  @Post('safety/sos')
  @UseGuards(DriverJwtAuthGuard)
  triggerSos(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: DriverSosDto,
  ) {
    return this.portalService.triggerSos(req.driver.driverId, dto);
  }

  @Post('support/tickets')
  @UseGuards(DriverJwtAuthGuard)
  createSupport(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: DriverSupportTicketDto,
  ) {
    return this.portalService.createSupportTicket(req.driver.driverId, dto);
  }

  @Get('support/tickets')
  @UseGuards(DriverJwtAuthGuard)
  listSupport(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.listSupportTickets(req.driver.driverId);
  }

  @Get('notifications')
  @UseGuards(DriverJwtAuthGuard)
  listNotifications(@Req() req: { driver: AuthenticatedDriver }) {
    return this.portalService.listNotifications(req.driver.driverId);
  }

  @Patch('notifications/:id/read')
  @UseGuards(DriverJwtAuthGuard)
  markNotificationRead(
    @Req() req: { driver: AuthenticatedDriver },
    @Param('id') id: string,
  ) {
    return this.portalService.markNotificationRead(req.driver.driverId, id);
  }
}
