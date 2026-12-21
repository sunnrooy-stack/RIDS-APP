import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedDriver,
  AuthenticatedUser,
  DriverJwtAuthGuard,
  JwtAuthGuard,
} from '../../common/auth.guard';
import {
  AdminJwtGuard,
  AdminPermissionGuard,
  AuthenticatedAdmin,
  RequireAdminPermissions,
} from '../admin/admin.guard';
import { IndiaComplianceService } from './india-compliance.service';

@Controller()
export class IndiaComplianceController {
  constructor(private readonly compliance: IndiaComplianceService) {}

  // Public Independent Privacy Notice & Document Versions
  @Get('privacy/notice')
  getNotice() {
    return this.compliance.getIndependentPrivacyNotice();
  }

  @Get('privacy/documents')
  getPublicDocuments() {
    return { documents: this.compliance.listPublicComplianceDocuments() };
  }

  // ==================== CUSTOMER DPDP RIGHTS ====================
  @Get('privacy/customer/summary')
  @UseGuards(JwtAuthGuard)
  getCustomerSummary(@Req() req: { user: AuthenticatedUser }) {
    return this.compliance.getSubjectSummary('CUSTOMER', req.user.userId);
  }

  @Post('privacy/customer/consents')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  recordCustomerConsent(
    @Req() req: { user: AuthenticatedUser; ip?: string },
    @Body()
    body: { purposeCode: string; granted: boolean; noticeVersion?: string },
  ) {
    return this.compliance.recordConsent('CUSTOMER', req.user.userId, {
      ...body,
      ip: req.ip,
    });
  }

  @Post('privacy/customer/age-check')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  recordCustomerAgeCheck(
    @Req() req: { user: AuthenticatedUser },
    @Body()
    body: {
      declaredAge: number;
      guardianName?: string;
      guardianContact?: string;
      verificationRef?: string;
    },
  ) {
    return this.compliance.recordAgeAndParentalConsent(
      'CUSTOMER',
      req.user.userId,
      body,
    );
  }

  @Post('privacy/customer/requests')
  @UseGuards(JwtAuthGuard)
  submitCustomerRequest(
    @Req() req: { user: AuthenticatedUser },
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
    return this.compliance.submitRightsRequest(
      'CUSTOMER',
      req.user.userId,
      body,
    );
  }

  @Get('privacy/customer/export')
  @UseGuards(JwtAuthGuard)
  exportCustomerData(@Req() req: { user: AuthenticatedUser }) {
    return this.compliance.exportPersonalData('CUSTOMER', req.user.userId);
  }

  // ==================== CAPTAIN DPDP RIGHTS ====================
  @Get('privacy/driver/summary')
  @UseGuards(DriverJwtAuthGuard)
  getDriverSummary(@Req() req: { driver: AuthenticatedDriver }) {
    return this.compliance.getSubjectSummary('DRIVER', req.driver.driverId);
  }

  @Post('privacy/driver/consents')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  recordDriverConsent(
    @Req() req: { driver: AuthenticatedDriver; ip?: string },
    @Body()
    body: { purposeCode: string; granted: boolean; noticeVersion?: string },
  ) {
    return this.compliance.recordConsent('DRIVER', req.driver.driverId, {
      ...body,
      ip: req.ip,
    });
  }

  @Post('privacy/driver/requests')
  @UseGuards(DriverJwtAuthGuard)
  submitDriverRequest(
    @Req() req: { driver: AuthenticatedDriver },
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
    return this.compliance.submitRightsRequest(
      'DRIVER',
      req.driver.driverId,
      body,
    );
  }

  @Get('privacy/driver/export')
  @UseGuards(DriverJwtAuthGuard)
  exportDriverData(@Req() req: { driver: AuthenticatedDriver }) {
    return this.compliance.exportPersonalData('DRIVER', req.driver.driverId);
  }

  // ==================== ADMIN INDIA COMPLIANCE & BREACH RESPONSE ====================
  @Get('admin/india-compliance/overview')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:read')
  getAdminOverview() {
    return this.compliance.getAdminComplianceOverview();
  }

  @Get('admin/india-compliance/requests')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:read')
  listAdminRequests(@Query('status') status?: string) {
    return this.compliance.listPrivacyRequests(status);
  }

  @Patch('admin/india-compliance/requests/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  processAdminRequest(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body()
    body: {
      status: 'IN_PROGRESS' | 'FULFILLED' | 'REJECTED';
      resolutionNotes: string;
    },
  ) {
    return this.compliance.processPrivacyRequest(req.admin.adminId, id, body);
  }

  @Post('admin/india-compliance/breaches')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  createBreach(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body()
    body: {
      title: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      affectedCategories: string[];
      affectedUserCount: number;
      containmentActions?: string;
      certInReportable?: boolean;
      dpdpReportable?: boolean;
      scenarioType?: string;
    },
  ) {
    return this.compliance.createBreachIncident(req.admin.adminId, body);
  }

  @Patch('admin/india-compliance/breaches/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  updateBreach(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body()
    body: {
      status?: string;
      certInRef?: string;
      markCertInReported?: boolean;
      markDpbInitialNotified?: boolean;
      markDpbDetailedSubmitted?: boolean;
      markAffectedUsersNotified?: boolean;
      containmentActions?: string;
      correctiveMeasures?: string;
      workflowStep?: string;
      finalReportSummary?: string;
      revokeAllActiveSessions?: boolean;
    },
  ) {
    return this.compliance.updateBreachIncident(req.admin.adminId, id, body);
  }

  @Post('admin/india-compliance/retention/run')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  @HttpCode(HttpStatus.OK)
  runRetentionSweep(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.compliance.runRetentionSweep(req.admin.adminId);
  }

  @Patch('admin/india-compliance/findings/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  updateFinding(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { status: string; remediation?: string },
  ) {
    return this.compliance.updateAuditFinding(req.admin.adminId, id, body);
  }

  @Post('admin/india-compliance/ntp-verify')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:read')
  @HttpCode(HttpStatus.OK)
  verifyNtp() {
    return this.compliance.verifyNtpClockSync();
  }

  @Patch('admin/india-compliance/legal-register/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  updateLegalRegister(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { implementationStatus: string; testingEvidence?: string },
  ) {
    return this.compliance.updateLegalRegisterItem(req.admin.adminId, id, body);
  }
}
