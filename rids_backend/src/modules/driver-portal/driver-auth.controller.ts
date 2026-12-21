import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedDriver,
  DriverJwtAuthGuard,
} from '../../common/auth.guard';
import {
  RefreshTokenDto,
  SendOtpDto,
  VerifyOtpDto,
} from '../auth/auth.dto';
import { DriverAuthService } from './driver-auth.service';

@Controller('driver/auth')
export class DriverAuthController {
  constructor(private readonly driverAuthService: DriverAuthService) {}

  @Post('send-otp')
  @HttpCode(HttpStatus.OK)
  sendOtp(@Body() dto: SendOtpDto) {
    return this.driverAuthService.sendOtp(dto.phone);
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.driverAuthService.verifyOtp(dto.phone, dto.otp, dto.challengeId);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshTokenDto) {
    return this.driverAuthService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @UseGuards(DriverJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  logout(@Req() req: { driver: AuthenticatedDriver }) {
    return this.driverAuthService.logout(req.driver.sessionId);
  }
}
