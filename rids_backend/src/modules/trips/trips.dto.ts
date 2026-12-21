import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentMethod, TripStatus, VehicleCategory } from '../../common/enums';

export class GeoPointDto {
  @IsString()
  @IsNotEmpty()
  address!: string;

  @IsNumber()
  lat!: number;

  @IsNumber()
  lng!: number;
}

export class EstimateTripDto {
  @ValidateNested()
  @Type(() => GeoPointDto)
  pickup!: GeoPointDto;

  @ValidateNested()
  @Type(() => GeoPointDto)
  drop!: GeoPointDto;

  @IsOptional()
  @IsString()
  couponCode?: string;
}

export class CreateTripDto {
  @ValidateNested()
  @Type(() => GeoPointDto)
  pickup!: GeoPointDto;

  @ValidateNested()
  @Type(() => GeoPointDto)
  drop!: GeoPointDto;

  @IsEnum(VehicleCategory)
  vehicleCategory!: VehicleCategory;

  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class CancelTripDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class DriverAcceptTripDto {
  @IsString()
  @IsNotEmpty()
  driverId!: string;
}

export class DriverUpdateTripStatusDto {
  @IsString()
  @IsNotEmpty()
  driverId!: string;

  @IsEnum(TripStatus)
  status!: TripStatus;

  @IsOptional()
  @IsString()
  startOtp?: string;
}
