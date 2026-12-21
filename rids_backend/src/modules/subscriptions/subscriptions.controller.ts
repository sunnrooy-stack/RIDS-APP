import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  AuthenticatedDriver,
  DriverJwtAuthGuard,
} from '../../common/auth.guard';
import { PaymentsService } from '../payments/payments.service';
import { SubscriptionsService } from './subscriptions.service';

export class SubscribePlanDto {
  @IsString()
  @IsNotEmpty()
  planCode!: string;

  @IsString()
  @IsNotEmpty()
  paymentMethod!: string;

  @IsBoolean()
  consentAccepted!: boolean;
}

export class VerifySubscriptionDto {
  @IsString()
  @IsNotEmpty()
  subscriptionId!: string;

  @IsString()
  @IsNotEmpty()
  providerOrderId!: string;

  @IsOptional()
  @IsString()
  providerPaymentId?: string;

  @IsOptional()
  @IsString()
  signature?: string;

  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}

@Controller('subscriptions')
@UseGuards(DriverJwtAuthGuard)
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get('plans')
  getPlans(@Req() req: { driver: AuthenticatedDriver }) {
    return this.subscriptionsService.getPlansAndStatus(req.driver.driverId);
  }

  @Post('subscribe')
  @HttpCode(HttpStatus.OK)
  subscribe(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: SubscribePlanDto,
  ) {
    return this.subscriptionsService.subscribe(
      req.driver.driverId,
      dto.planCode,
      dto.paymentMethod,
      dto.consentAccepted,
    );
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(
    @Req() req: { driver: AuthenticatedDriver },
    @Body() dto: VerifySubscriptionDto,
  ) {
    return this.subscriptionsService.verifySubscriptionPayment(
      req.driver.driverId,
      dto.subscriptionId,
      dto.providerOrderId,
      dto.providerPaymentId,
      dto.signature,
      dto.simulateFailure,
    );
  }

  @Post('sandbox-sign')
  @HttpCode(HttpStatus.OK)
  sandboxSign(@Body() body: { orderId: string; paymentId: string }) {
    return {
      signature: this.paymentsService.generateSandboxSignature(
        body.orderId,
        body.paymentId,
      ),
    };
  }
}
