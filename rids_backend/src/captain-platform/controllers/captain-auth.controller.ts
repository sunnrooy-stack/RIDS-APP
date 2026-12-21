import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { CaptainIdentityAuthService } from '../services/captain-identity.service';

@Controller('captain-platform/auth')
export class CaptainPlatformAuthController {
  constructor(private readonly identity: CaptainIdentityAuthService) {}

  @Post('register')
  register(
    @Req() req: { ip?: string },
    @Body()
    body: {
      phone: string;
      fullName: string;
      workingCity: string;
      email?: string;
      serviceCategories?: string[];
      termsAccepted: boolean;
    },
  ) {
    return this.identity.registerCaptain({ ...body, ipAddress: req.ip });
  }

  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  requestOtp(@Req() req: { ip?: string }, @Body() body: { phone: string }) {
    return this.identity.requestOtp(body.phone, req.ip);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  verifyOtp(
    @Req() req: { ip?: string; headers?: Record<string, string> },
    @Body() body: { phone: string; otp: string; deviceUuid: string },
  ) {
    return this.identity.verifyOtpAndIssueTokens({
      ...body,
      ipAddress: req.ip,
      userAgent: req.headers?.['user-agent'],
    });
  }

  @Post('token/refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() body: { refreshToken: string }) {
    return this.identity.rotateRefreshToken(body.refreshToken);
  }
}
