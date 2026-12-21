import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import {
  AdminActionReasonDto,
  AdminLoginDto,
  AdminMfaVerifyDto,
  AdminRefreshDto,
  CreateAdminUserDto,
  CreateAnnouncementDto,
  CreateComplianceDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  UpdateAdminUserDto,
  UpsertCityDto,
  UpsertCouponDto,
  UpsertFareConfigDto,
  UpsertSubscriptionPlanDto,
  VerifyDriverAdminDto,
} from './admin.dto';
import {
  AdminJwtGuard,
  AdminPermissionGuard,
  AuthenticatedAdmin,
  RequireAdminPermissions,
} from './admin.guard';
import { AdminService } from './admin.service';
import { UserManagementService } from '../../user-platform/services/user-management.service';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminAuthService: AdminAuthService,
    private readonly adminService: AdminService,
    @Optional() private readonly userPlatformAdmin?: UserManagementService,
  ) {}

  // ==================== AUTH & SECURITY ====================
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  login(
    @Req() req: { ip?: string; headers?: Record<string, string> },
    @Body() dto: AdminLoginDto,
  ) {
    return this.adminAuthService.login(
      dto.email,
      dto.password,
      req.ip,
      req.headers?.['user-agent'],
    );
  }

  @Post('auth/verify-mfa')
  @HttpCode(HttpStatus.OK)
  verifyMfa(
    @Req() req: { ip?: string; headers?: Record<string, string> },
    @Body() dto: AdminMfaVerifyDto,
  ) {
    return this.adminAuthService.verifyMfa(
      dto.mfaToken,
      dto.code,
      req.ip,
      req.headers?.['user-agent'],
    );
  }

  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  refresh(
    @Req() req: { ip?: string; headers?: Record<string, string> },
    @Body() dto: AdminRefreshDto,
  ) {
    return this.adminAuthService.refresh(
      dto.refreshToken,
      req.ip,
      req.headers?.['user-agent'],
    );
  }

  @Post('auth/request-password-reset')
  @HttpCode(HttpStatus.OK)
  requestReset(@Body() dto: RequestPasswordResetDto) {
    return this.adminAuthService.requestPasswordReset(dto.email);
  }

  @Post('auth/reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.adminAuthService.resetPassword(dto.token, dto.newPassword);
  }

  @Post('auth/logout')
  @UseGuards(AdminJwtGuard)
  @HttpCode(HttpStatus.OK)
  logout(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminAuthService.logout(req.admin.sessionId);
  }

  @Post('auth/mfa/setup')
  @UseGuards(AdminJwtGuard)
  setupMfa(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminAuthService.setupMfa(req.admin.adminId);
  }

  @Post('auth/mfa/enable')
  @UseGuards(AdminJwtGuard)
  @HttpCode(HttpStatus.OK)
  enableMfa(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() body: { code: string },
  ) {
    return this.adminAuthService.enableMfa(req.admin.adminId, body.code);
  }

  @Get('auth/sessions')
  @UseGuards(AdminJwtGuard)
  getSessions(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminAuthService.getSessions(req.admin.adminId);
  }

  @Delete('auth/sessions/:id')
  @UseGuards(AdminJwtGuard)
  revokeSession(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
  ) {
    return this.adminAuthService.revokeSession(req.admin.adminId, id);
  }

  @Get('auth/login-history')
  @UseGuards(AdminJwtGuard)
  getLoginHistory(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminAuthService.getLoginHistory(
      req.admin.role === 'SUPER_ADMIN' ? undefined : req.admin.adminId,
    );
  }

  // ==================== DASHBOARD & MONITORING ====================
  @Get('dashboard')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('dashboard:read')
  getDashboard(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('range') range?: string,
    @Query('city') city?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.adminService.getDashboard(req.admin, range, city, from, to);
  }

  @Get('live-monitoring')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('monitoring:read')
  getLiveMonitoring(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('vehicleCategory') vehicleCategory?: string,
    @Query('status') status?: string,
    @Query('online') online?: string,
    @Query('search') search?: string,
  ) {
    return this.adminService.getLiveMonitoring(req.admin, {
      vehicleCategory,
      status,
      online,
      search,
    });
  }

  // ==================== CUSTOMERS & PLATFORM USERS ====================
  @Get('users')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('customers:read')
  listCustomers(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('search') search?: string,
    @Query('source') source?: string,
  ) {
    if (
      this.userPlatformAdmin &&
      (source === 'platform' || source === 'rids_user_db')
    ) {
      return this.userPlatformAdmin.adminListUsers(search);
    }
    return this.adminService.listCustomers(req.admin, search);
  }

  @Get('users/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('customers:read')
  async getCustomer(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
  ) {
    if (this.userPlatformAdmin && (await this.userPlatformAdmin.adminHasUser(id))) {
      return this.userPlatformAdmin.adminGetUserDetail(id);
    }
    return this.adminService.getCustomerDetail(req.admin, id);
  }

  @Post('users/:id/suspend')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('customers:write')
  @HttpCode(HttpStatus.OK)
  async suspendCustomer(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: AdminActionReasonDto,
  ) {
    if (this.userPlatformAdmin && (await this.userPlatformAdmin.adminHasUser(id))) {
      return this.userPlatformAdmin.adminSuspendUser(
        id,
        req.admin.adminId,
        dto.reason ?? 'Admin suspension',
      );
    }
    return this.adminService.suspendCustomer(req.admin, id, dto.reason);
  }

  @Post('users/:id/restore')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('customers:write')
  @HttpCode(HttpStatus.OK)
  async restoreCustomer(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: AdminActionReasonDto,
  ) {
    if (this.userPlatformAdmin && (await this.userPlatformAdmin.adminHasUser(id))) {
      return this.userPlatformAdmin.adminRestoreUser(
        id,
        req.admin.adminId,
        dto.reason ?? 'Admin restoration',
      );
    }
    return this.adminService.restoreCustomer(req.admin, id, dto.reason);
  }

  @Post('users/:id/notify')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('notifications:write')
  @HttpCode(HttpStatus.OK)
  notifyCustomer(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { title: string; body: string },
  ) {
    return this.adminService.notifyCustomer(
      req.admin,
      id,
      body.title,
      body.body,
    );
  }

  // ==================== DRIVERS, DOCUMENTS & VEHICLES ====================
  @Get('drivers')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('drivers:read')
  listDrivers(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('search') search?: string,
    @Query('city') city?: string,
  ) {
    return this.adminService.listDrivers(req.admin, search, city);
  }

  @Get('drivers/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('drivers:read')
  getDriver(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
  ) {
    return this.adminService.getDriverDetail(req.admin, id);
  }

  @Post('drivers/:id/verify')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('drivers:write')
  @HttpCode(HttpStatus.OK)
  verifyDriver(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: VerifyDriverAdminDto,
  ) {
    return this.adminService.verifyDriver(req.admin, id, dto);
  }

  @Post('drivers/:id/notify')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('notifications:write')
  @HttpCode(HttpStatus.OK)
  notifyDriver(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { title: string; body: string },
  ) {
    return this.adminService.notifyDriver(req.admin, id, body.title, body.body);
  }

  @Get('documents')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('documents:read')
  listDocuments(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminService.listDocuments(req.admin);
  }

  @Post('documents/:id/review')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('documents:write')
  @HttpCode(HttpStatus.OK)
  reviewDocument(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { status: string; reason?: string },
  ) {
    return this.adminService.reviewDocument(
      req.admin,
      id,
      body.status,
      body.reason,
    );
  }

  @Get('vehicles')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('vehicles:read')
  listVehicles(@Req() req: { admin: AuthenticatedAdmin }) {
    return this.adminService.listVehicles(req.admin);
  }

  // ==================== TRIPS / BOOKINGS ====================
  @Get('trips')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('trips:read')
  listTrips(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('vehicleCategory') vehicleCategory?: string,
  ) {
    return this.adminService.listTrips(
      req.admin,
      status,
      search,
      vehicleCategory,
    );
  }

  @Get('trips/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('trips:read')
  getTrip(@Param('id') id: string) {
    return this.adminService.getTripDetail(id);
  }

  // ==================== PRICING / FARES & CITIES ====================
  @Get('pricing')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('pricing:read')
  listPricing() {
    return this.adminService.listFareConfigs();
  }

  @Post('pricing')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('pricing:write')
  upsertPricing(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: UpsertFareConfigDto,
  ) {
    return this.adminService.upsertFareConfig(req.admin, dto);
  }

  @Get('cities')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('cities:read')
  listCities() {
    return this.adminService.listCities();
  }

  @Post('cities')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('cities:write')
  upsertCity(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: UpsertCityDto,
  ) {
    return this.adminService.upsertCity(req.admin, dto);
  }

  // ==================== SUBSCRIPTIONS, FINANCE, REFUNDS & PAYOUTS ====================
  @Get('subscriptions')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('subscriptions:read')
  getSubscriptions() {
    return this.adminService.getSubscriptionsOverview();
  }

  @Post('subscription-plans')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('subscriptions:write')
  upsertPlan(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: UpsertSubscriptionPlanDto,
  ) {
    return this.adminService.upsertSubscriptionPlan(req.admin, dto);
  }

  @Get('payments')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance:read')
  getPayments() {
    return this.adminService.getPaymentsAndRevenue();
  }

  @Get('refunds')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance:read')
  getRefunds() {
    const data = this.adminService.getPaymentsAndRevenue();
    return { refunds: data.refunds };
  }

  @Get('revenue')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance:read')
  getRevenue() {
    const data = this.adminService.getPaymentsAndRevenue();
    return { revenue: data.revenue };
  }

  @Post('payments/:id/refund')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance:write')
  @HttpCode(HttpStatus.OK)
  refundPayment(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: AdminActionReasonDto,
  ) {
    return this.adminService.processRefund(req.admin, id, dto.reason);
  }

  @Get('payouts')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('payouts:read')
  listPayouts() {
    return this.adminService.listPayouts();
  }

  @Post('payouts')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('payouts:write')
  createPayout(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() body: { driverId: string; amount: number; payoutRef: string },
  ) {
    return this.adminService.createPayoutRequest(
      req.admin,
      body.driverId,
      body.amount,
      body.payoutRef,
    );
  }

  @Post('payouts/:id/approve')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('payouts:write')
  @HttpCode(HttpStatus.OK)
  approvePayout(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: AdminActionReasonDto,
  ) {
    return this.adminService.approvePayout(req.admin, id, dto.reason);
  }

  // ==================== COUPONS, SUPPORT, SAFETY, NOTIFICATIONS ====================
  @Get('coupons')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('coupons:read')
  listCoupons() {
    return this.adminService.listCouponsAndReferrals();
  }

  @Post('coupons')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('coupons:write')
  upsertCoupon(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: UpsertCouponDto,
  ) {
    return this.adminService.upsertCoupon(req.admin, dto);
  }

  @Get('support/tickets')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('support:read')
  listTickets() {
    return this.adminService.listSupportTickets();
  }

  @Patch('support/tickets/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('support:write')
  updateTicket(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { status: string; resolutionNotes?: string },
  ) {
    return this.adminService.updateSupportTicket(
      req.admin,
      id,
      body.status,
      body.resolutionNotes,
    );
  }

  @Get('incidents')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('safety:read')
  listIncidents() {
    return this.adminService.listIncidents();
  }

  @Patch('incidents/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('safety:write')
  updateIncident(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() body: { status: string; resolutionNotes?: string },
  ) {
    return this.adminService.updateIncident(
      req.admin,
      id,
      body.status,
      body.resolutionNotes,
    );
  }

  @Get('notifications/announcements')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('notifications:write')
  listAnnouncements() {
    return this.adminService.listAnnouncements();
  }

  @Post('notifications/announcements')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('notifications:write')
  sendAnnouncement(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: CreateAnnouncementDto,
  ) {
    return this.adminService.broadcastAnnouncement(req.admin, dto);
  }

  // ==================== COMPLIANCE, REPORTS, SETTINGS, ADMINS, AUDIT ====================
  @Get('compliance')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:read')
  listCompliance() {
    return this.adminService.listCompliance();
  }

  @Post('compliance')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('compliance:write')
  createCompliance(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: CreateComplianceDto,
  ) {
    return this.adminService.createCompliance(req.admin, dto);
  }

  @Get('reports')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('reports:read')
  getReports(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('type') type?: string,
  ) {
    return this.adminService.getReports(req.admin, type);
  }

  @Get('reports/export')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('reports:read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  exportCsv(
    @Req() req: { admin: AuthenticatedAdmin },
    @Query('type') type?: string,
  ) {
    return this.adminService.exportReportCsv(req.admin, type);
  }

  @Get('settings')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('settings:read')
  getSettings() {
    return this.adminService.getSettings();
  }

  @Patch('settings')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('settings:write')
  updateSettings(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() body: Record<string, unknown>,
  ) {
    return this.adminService.updateSettings(req.admin, body);
  }

  @Get('admins')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('admins:manage')
  listAdmins() {
    return this.adminService.listAdmins();
  }

  @Post('admins')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('admins:manage')
  createAdmin(
    @Req() req: { admin: AuthenticatedAdmin },
    @Body() dto: CreateAdminUserDto,
  ) {
    return this.adminService.createAdminUser(req.admin, dto);
  }

  @Patch('admins/:id')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('admins:manage')
  updateAdmin(
    @Req() req: { admin: AuthenticatedAdmin },
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
  ) {
    return this.adminService.updateAdminUser(req.admin, id, dto);
  }

  @Get('audit-logs')
  @UseGuards(AdminJwtGuard, AdminPermissionGuard)
  @RequireAdminPermissions('audit:read')
  listAuditLogs() {
    return this.adminService.listAuditLogs();
  }
}
