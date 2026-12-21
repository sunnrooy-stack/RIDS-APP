import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CrossDbBridgeGuard } from '../security/captain-zero-trust.guard';
import { CaptainFinanceService } from '../services/captain-finance.service';
import { DispatchEngineService } from '../services/dispatch-engine.service';

@Controller('captain-platform/internal/bridge')
@UseGuards(CrossDbBridgeGuard)
export class CrossDbBridgeController {
  constructor(
    private readonly dispatch: DispatchEngineService,
    private readonly finance: CaptainFinanceService,
  ) {}

  @Post('dispatch')
  @HttpCode(HttpStatus.OK)
  dispatchRide(@Body() payload: Record<string, unknown>) {
    const forbiddenFields = [
      'customerPhone',
      'customerEmail',
      'customerAddress',
      'customerFullProfile',
    ];
    for (const f of forbiddenFields) {
      if (f in payload) {
        throw new BadRequestException(
          `DATA MINIMIZATION VIOLATION: "${f}" cannot be stored in rids_captain_db.`,
        );
      }
    }
    return this.dispatch.dispatchRideRequest(payload as any);
  }

  @Post('earnings/settle')
  @HttpCode(HttpStatus.OK)
  settleCompletedRide(@Body() body: any) {
    return this.finance.recordRideEarningTransactional(body);
  }
}
