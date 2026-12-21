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
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { VehicleCategory } from '../../common/enums';
import { OffersService } from './offers.service';

export class ApplyOfferDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsNumber()
  @Min(1)
  fareAmount!: number;

  @IsOptional()
  @IsEnum(VehicleCategory)
  vehicleCategory?: VehicleCategory;
}

@Controller('offers')
@UseGuards(JwtAuthGuard)
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get()
  list(@Req() req: { user: AuthenticatedUser }) {
    return this.offersService.listOffers(req.user.userId);
  }

  @Post('apply')
  @HttpCode(HttpStatus.OK)
  apply(@Req() req: { user: AuthenticatedUser }, @Body() dto: ApplyOfferDto) {
    return this.offersService.validateAndComputeDiscount(
      req.user.userId,
      dto.code,
      dto.fareAmount,
      dto.vehicleCategory,
    );
  }
}
