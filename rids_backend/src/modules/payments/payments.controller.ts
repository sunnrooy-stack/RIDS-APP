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
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { CreatePaymentDto, VerifyPaymentDto } from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('create')
  create(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentsService.createPayment(req.user.userId, dto);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: VerifyPaymentDto,
  ) {
    return this.paymentsService.verifyPayment(req.user.userId, dto);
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

  @Get('history')
  history(@Req() req: { user: AuthenticatedUser }) {
    return this.paymentsService.getHistory(req.user.userId);
  }

  @Get(':id/receipt')
  receipt(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.paymentsService.getReceipt(req.user.userId, id);
  }
}
