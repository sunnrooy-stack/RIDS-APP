import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  CaptainAuthContext,
  CaptainRoles,
  CaptainZeroTrustGuard,
  RequireAdminMfa,
} from '../security/captain-zero-trust.guard';
import { PrivacyManagementService } from '../services/privacy-management.service';

@Controller('captain-platform/privacy-center')
@UseGuards(CaptainZeroTrustGuard)
export class PrivacyController {
  constructor(private readonly privacy: PrivacyManagementService) {}

  @Post('consents')
  @CaptainRoles('CAPTAIN')
  @HttpCode(HttpStatus.OK)
  recordConsent(
    @Req() req: { captainAuth: CaptainAuthContext; ip?: string },
    @Body()
    body: {
      purposeCode: string;
      noticeVersion: string;
      noticeSummary: string;
      granted: boolean;
    },
  ) {
    return this.privacy.recordPurposeConsent({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
      ipAddress: req.ip,
    });
  }

  @Post('requests')
  @CaptainRoles('CAPTAIN')
  submitRequest(
    @Req() req: { captainAuth: CaptainAuthContext },
    @Body()
    body: {
      requestType:
        | 'ACCESS'
        | 'CORRECTION'
        | 'ERASURE'
        | 'PORTABILITY'
        | 'GRIEVANCE'
        | 'CONSENT_WITHDRAWAL';
      details: string;
    },
  ) {
    return this.privacy.submitPrivacyRequest({
      captainUuid: req.captainAuth.actorUuid,
      ...body,
    });
  }

  @Get('export/:captainUuid')
  @CaptainRoles('CAPTAIN', 'SUPER_ADMIN')
  exportData(
    @Param('captainUuid') captainUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    return this.privacy.exportCaptainPortabilityData(
      captainUuid,
      req.captainAuth.actorUuid,
      req.captainAuth.roles[0],
    );
  }

  @Post('erasure/:captainUuid/:deletionUuid/execute')
  @CaptainRoles('SUPER_ADMIN', 'ADMIN')
  @RequireAdminMfa()
  executeErasure(
    @Param('captainUuid') captainUuid: string,
    @Param('deletionUuid') deletionUuid: string,
    @Req() req: { captainAuth: CaptainAuthContext },
  ) {
    return this.privacy.fulfillErasureRequest(
      captainUuid,
      deletionUuid,
      req.captainAuth.actorUuid,
    );
  }
}
