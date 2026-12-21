import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainDocType,
  CaptainLocationHistory,
  CaptainLocationHistoryDocument,
  CaptainRideRequest,
  CaptainRideRequestDocument,
  CaptainSupport,
  CaptainSupportDocument,
  VerificationState,
} from '../database/schemas';
import {
  AllowCustomerTripPin,
  CaptainAuthContext,
  CaptainRoles,
  CaptainZeroTrustGuard,
  RequireAdminMfa,
} from '../security/captain-zero-trust.guard';
import { CaptainDocumentStorageService } from '../security/document-storage.service';
import { SecurityMonitoringService } from '../security/security-monitoring.service';
import { CaptainFinanceService } from '../services/captain-finance.service';
import { CaptainFleetService } from '../services/captain-fleet.service';
import { CaptainIdentityAuthService } from '../services/captain-identity.service';
import { DispatchEngineService } from '../services/dispatch-engine.service';
import { GpsIngestionService } from '../services/gps-ingestion.service';

@Controller('captain-platform')
@UseGuards(CaptainZeroTrustGuard)
export class CaptainPlatformController {
  constructor(
    private readonly identity: CaptainIdentityAuthService,
    private readonly fleet: CaptainFleetService,
    private readonly gpsIngestion: GpsIngestionService,
    private readonly dispatch: DispatchEngineService,
    private readonly finance: CaptainFinanceService,
    private readonly docStorage: CaptainDocumentStorageService,
    private readonly monitoring: SecurityMonitoringService,
    private readonly redis: RedisClusterService,
    @InjectModel(CaptainLocationHistory.name, CAPTAIN_DB_CONNECTION)
    private readonly locationHistoryModel: Model<CaptainLocationHistoryDocument>,
    @InjectModel(CaptainRideRequest.name, CAPTAIN_DB_CONNECTION)
    private readonly rideRequestModel: Model<CaptainRideRequestDocument>,
    @InjectModel(CaptainSupport.name, CAPTAIN_DB_CONNECTION)
    private readonly supportModel: Model<CaptainSupportDocument>,
  ) {}

  @Get('captains/me')
  @CaptainRoles('CAPTAIN')
  getMyProfile(@Req() req: { captainAuth: CaptainAuthContext }) {
    return this.identity.getCaptainProfile(req.captainAuth.actorUuid, true);
  }

  @Post('devices')
  @CaptainRoles('CAPTAIN')
  @HttpCode(HttpStatus.OK)
  registerDevice(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      deviceUuid: string;
      platform?: string;
      deviceModel?: string;
      fcmToken?: string;
    },
  ) {
    return this.identity.upsertDevice({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Post('vehicles')
  @CaptainRoles('CAPTAIN')
  upsertVehicle(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      category: string;
      model: string;
      color?: string;
      registrationNumber: string;
      passengerCapacity: number;
    },
  ) {
    return this.fleet.upsertVehicle({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Post('documents')
  @CaptainRoles('CAPTAIN')
  uploadDocument(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      docType: CaptainDocType | string;
      rawDocNumber: string;
      mimeType?: string;
      fileSizeBytes?: number;
      fileContentSample?: string;
      expiryDate?: string;
    },
  ) {
    return this.fleet.uploadProtectedDocument({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Get('documents/:documentUuid/signed-url')
  @CaptainRoles('CAPTAIN', 'CAPTAIN_COMPLIANCE')
  getSignedDocumentUrl(
    @Param('documentUuid') documentUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    return this.fleet.issueSignedDocumentUrl(documentUuid, req.captainAuth);
  }

  @Get('documents/:documentUuid/stream')
  @CaptainRoles('CAPTAIN', 'CAPTAIN_COMPLIANCE')
  verifyStreamAccess(
    @Param('documentUuid') documentUuid: string,
    @Query('token') token: string,
  ) {
    const verified = this.docStorage.verifySignedToken(token, documentUuid);
    return {
      authorized: true,
      documentUuid: verified.documentUuid,
      viewerUuid: verified.viewerUuid,
      expiresAt: new Date(verified.exp * 1000).toISOString(),
    };
  }

  @Post('verifications/:captainUuid')
  @CaptainRoles('CAPTAIN_COMPLIANCE', 'ADMIN', 'SUPER_ADMIN')
  @RequireAdminMfa()
  verifyCaptain(
    @Param('captainUuid') captainUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body() body: { status: VerificationState; decisionNotes?: string },
  ) {
    return this.fleet.verifyCaptainEligibility({
      captainUuid,
      reviewerUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Patch('availability')
  @CaptainRoles('CAPTAIN')
  setAvailability(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      isOnline: boolean;
      activeVehicleCategory: string;
      serviceCity: string;
    },
  ) {
    return this.dispatch.setAvailability({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Post('gps/ingest')
  @CaptainRoles('CAPTAIN')
  @HttpCode(HttpStatus.OK)
  ingestGpsFastPath(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      city: string;
      lng: number;
      lat: number;
      speedKmh?: number;
      deviceUuid?: string;
      activeTripUuid?: string;
    },
  ) {
    return this.gpsIngestion.ingestPing({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Get('trips/:bookingUuid/assigned-driver-live')
  @AllowCustomerTripPin()
  @CaptainRoles('CUSTOMER', 'CAPTAIN', 'OPERATIONS')
  async getAssignedDriverLiveForTrip(
    @Param('bookingUuid') bookingUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    const reqDoc = await this.rideRequestModel
      .findOne({
        bookingUuid,
        dispatchStatus: { $in: ['ACCEPTED', 'AUTO_ACCEPTED'] },
      })
      .lean();
    if (!reqDoc) throw new NotFoundException('Active assigned ride not found.');

    if (
      req.captainAuth.roles.includes('CUSTOMER') &&
      reqDoc.customerUuid !== req.captainAuth.actorUuid
    ) {
      await this.monitoring.raiseIncident({
        subjectUuid: req.captainAuth.actorUuid,
        category: 'ABNORMAL_GPS_ACCESS',
        severity: 'HIGH',
        evidenceSummary: `Customer attempted GPS read for unrelated trip ${bookingUuid}.`,
      });
      throw new ForbiddenException('LOCATION PRIVACY BLOCK: Unrelated ride denied.');
    }

    const cachedRaw = await this.redis.get(`captain_geo:${reqDoc.captainUuid}`);
    const parsed = cachedRaw
      ? (JSON.parse(cachedRaw) as { lat: number; lng: number; ts: number })
      : null;

    return {
      bookingUuid,
      vehicleCategory: reqDoc.vehicleCategory,
      liveCoordinates: parsed ? [parsed.lng, parsed.lat] : null,
      updatedAt: parsed ? new Date(parsed.ts).toISOString() : null,
    };
  }

  @Get('locations/:captainUuid/history')
  @CaptainRoles('CAPTAIN', 'OPERATIONS', 'SUPER_ADMIN')
  @RequireAdminMfa()
  async getLocationHistory(
    @Param('captainUuid') captainUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    if (
      req.captainAuth.roles.includes('CAPTAIN') &&
      req.captainAuth.actorUuid !== captainUuid
    ) {
      throw new ForbiddenException('IDOR BLOCK: Cannot access another driver GPS history.');
    }
    return this.locationHistoryModel
      .find({ captainUuid })
      .sort({ recordedAt: -1 })
      .limit(50)
      .select('location recordedAt activeTripUuid')
      .lean();
  }

  @Post('ride-requests/:bookingUuid/accept')
  @CaptainRoles('CAPTAIN')
  @HttpCode(HttpStatus.OK)
  acceptRide(
    @Param('bookingUuid') bookingUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    return this.dispatch.assignRideAtomically(req.captainAuth.actorUuid, bookingUuid);
  }

  @Get('wallet')
  @CaptainRoles('CAPTAIN', 'CAPTAIN_FINANCE', 'FINANCE')
  getWallet(@Req() req: { captainAuth: CaptainAuthContext }) {
    return this.finance.getWalletSummary(req.captainAuth.actorUuid);
  }

  @Post('payouts')
  @CaptainRoles('CAPTAIN', 'CAPTAIN_FINANCE', 'FINANCE')
  requestPayout(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      amountInr: string;
      method: 'UPI' | 'IMPS' | 'NEFT';
      rawDestination: string;
      idempotencyKey: string;
    },
  ) {
    return this.finance.createPayoutTransactional({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Post('support/tickets')
  @CaptainRoles('CAPTAIN')
  createTicket(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body() body: { category: string; subject: string; description: string },
  ) {
    return this.supportModel.create({
      ticketUuid: uuidv4(),
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Get('support/tickets/:ticketUuid')
  @CaptainRoles('CAPTAIN', 'CUSTOMER_SUPPORT', 'CAPTAIN_SUPPORT')
  async getScopedSupportTicket(
    @Param('ticketUuid') ticketUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    const ticket = await this.supportModel.findOne({ ticketUuid }).lean();
    if (!ticket) throw new NotFoundException('Ticket not found.');

    if (req.captainAuth.roles.includes('CUSTOMER_SUPPORT')) {
      const assigned = req.captainAuth.assignedTicketUuids ?? [];
      if (!assigned.includes(ticketUuid)) {
        throw new ForbiddenException('SUPPORT SCOPE BLOCK: Ticket not assigned.');
      }
    } else if (
      req.captainAuth.roles.includes('CAPTAIN') &&
      ticket.captainUuid !== req.captainAuth.actorUuid
    ) {
      throw new ForbiddenException('IDOR BLOCK: Not your support ticket.');
    }
    return ticket;
  }

  @Get('security/incidents')
  @CaptainRoles('SUPER_ADMIN', 'ADMIN')
  @RequireAdminMfa()
  listSecurityIncidents() {
    return this.monitoring.listIncidents();
  }
}
