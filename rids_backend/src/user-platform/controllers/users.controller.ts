import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccountDeletionDto,
  LoginPlatformUserDto,
  RecoverAccountDto,
  RefreshUserSessionDto,
  RegisterDeviceDto,
  RegisterPlatformUserDto,
  UpdatePlatformUserProfileDto,
  VerifyContactDto,
} from '../dto/user-platform.dto';
import {
  AuthenticatedPlatformUser,
  UserJwtGuard,
  UserRateLimitGuard,
  UserRatePolicy,
} from '../security/user-auth.guard';
import { UserManagementService } from '../services/user-management.service';

@Controller('users')
export class UsersController {
  constructor(private readonly userService: UserManagementService) {}

  private metaFromReq(req: { ip?: string; headers?: Record<string, unknown> }) {
    return {
      ip: req.ip || 'unknown',
      userAgent: String(req.headers?.['user-agent'] ?? ''),
    };
  }

  @Post('register')
  @UseGuards(UserRateLimitGuard)
  @UserRatePolicy('auth')
  register(@Body() dto: RegisterPlatformUserDto, @Req() req: any) {
    return this.userService.registerUser(dto, this.metaFromReq(req));
  }

  @Post('login')
  @UseGuards(UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginPlatformUserDto, @Req() req: any) {
    return this.userService.loginUser(dto, this.metaFromReq(req));
  }

  @Post('refresh')
  @UseGuards(UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshUserSessionDto, @Req() req: any) {
    return this.userService.refreshSession(
      dto.refreshToken,
      dto.deviceId,
      this.metaFromReq(req),
    );
  }

  @Post('recover')
  @UseGuards(UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  recover(@Body() dto: RecoverAccountDto, @Req() req: any) {
    return this.userService.recoverAccount(dto, this.metaFromReq(req));
  }

  @Get('profile')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('normal_api')
  getProfile(@Req() req: { authUser: AuthenticatedPlatformUser }) {
    return this.userService.getProfile(req.authUser.userId);
  }

  @Patch('profile')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('profile_update')
  updateProfile(
    @Req() req: { authUser: AuthenticatedPlatformUser; ip?: string; headers?: Record<string, unknown> },
    @Body() dto: UpdatePlatformUserProfileDto,
  ) {
    return this.userService.updateProfile(
      req.authUser.userId,
      dto,
      this.metaFromReq(req),
    );
  }

  @Post('verify-phone')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  verifyPhone(
    @Req() req: { authUser: AuthenticatedPlatformUser },
    @Body() dto: VerifyContactDto,
  ) {
    return this.userService.verifyPhone(req.authUser.userId, dto.code);
  }

  @Post('verify-email')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  verifyEmail(
    @Req() req: { authUser: AuthenticatedPlatformUser },
    @Body() dto: VerifyContactDto,
  ) {
    return this.userService.verifyEmail(req.authUser.userId, dto.code);
  }

  @Post('devices')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('normal_api')
  registerDevice(
    @Req() req: { authUser: AuthenticatedPlatformUser },
    @Body() dto: RegisterDeviceDto,
  ) {
    return this.userService.registerDevice(req.authUser.userId, dto);
  }

  @Get('sessions')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('normal_api')
  listSessions(@Req() req: { authUser: AuthenticatedPlatformUser }) {
    return this.userService.listSessions(req.authUser.userId);
  }

  @Post('logout')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  logout(
    @Req() req: { authUser: AuthenticatedPlatformUser; ip?: string; headers?: Record<string, unknown> },
  ) {
    return this.userService.logoutSession(
      req.authUser.userId,
      req.authUser.sessionId,
      this.metaFromReq(req),
    );
  }

  @Post('logout-all')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('auth')
  @HttpCode(HttpStatus.OK)
  logoutAll(
    @Req() req: { authUser: AuthenticatedPlatformUser; ip?: string; headers?: Record<string, unknown> },
  ) {
    return this.userService.logoutAllDevices(
      req.authUser.userId,
      this.metaFromReq(req),
    );
  }

  @Get('activity')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('data_export')
  activity(
    @Req() req: { authUser: AuthenticatedPlatformUser },
    @Query('limit') limitStr?: string,
  ) {
    const limit = limitStr ? parseInt(limitStr, 10) || 50 : 50;
    return this.userService.getUserActivity(req.authUser.userId, limit);
  }

  @Post('account-deletion')
  @UseGuards(UserJwtGuard, UserRateLimitGuard)
  @UserRatePolicy('financial_sensitive')
  @HttpCode(HttpStatus.OK)
  requestDeletion(
    @Req() req: { authUser: AuthenticatedPlatformUser; ip?: string; headers?: Record<string, unknown> },
    @Body() dto: AccountDeletionDto,
  ) {
    return this.userService.requestAccountDeletion(
      req.authUser.userId,
      dto,
      this.metaFromReq(req),
    );
  }
}
