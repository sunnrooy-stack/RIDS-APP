import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { DriverApiGuard, JwtAuthGuard } from '../../common/auth.guard';
import { VehicleCategory } from '../../common/enums';
import { DriversService } from './drivers.service';

export class RegisterDriverDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsEnum(VehicleCategory)
  vehicleCategory!: VehicleCategory;

  @IsString()
  @IsNotEmpty()
  vehicleModel!: string;

  @IsString()
  @IsNotEmpty()
  vehicleColor!: string;

  @IsString()
  @IsNotEmpty()
  registrationNumber!: string;
}

export class UpdateDriverLocationDto {
  @IsString()
  @IsNotEmpty()
  driverId!: string;

  @IsNumber()
  lat!: number;

  @IsNumber()
  lng!: number;

  @IsOptional()
  @IsNumber()
  heading?: number;

  @IsBoolean()
  isOnline!: boolean;

  @IsBoolean()
  isAvailable!: boolean;

  @IsBoolean()
  locationSharingEnabled!: boolean;

  @IsOptional()
  @IsString()
  activeTripId?: string;

  @IsOptional()
  @IsNumber()
  etaMinutes?: number;
}

@Controller()
export class DriversController {
  constructor(private readonly driversService: DriversService) {}

  @Get('drivers/nearby')
  @UseGuards(JwtAuthGuard)
  nearby(
    @Query('lat') latStr: string,
    @Query('lng') lngStr: string,
    @Query('radiusKm') radiusStr?: string,
    @Query('vehicleCategory') vehicleCategory?: VehicleCategory,
  ) {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    const radiusKm = radiusStr ? Number(radiusStr) : 5;
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return { drivers: [] };
    }
    return {
      drivers: this.driversService.getNearbyDrivers(
        lat,
        lng,
        radiusKm,
        vehicleCategory,
      ),
    };
  }
}
