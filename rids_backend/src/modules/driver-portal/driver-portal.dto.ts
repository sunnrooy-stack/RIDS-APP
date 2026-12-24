import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { VehicleCategory } from '../../common/enums';

export class DriverDocumentInputDto {
  @IsIn([
    'DRIVING_LICENCE',
    'PAN_CARD',
    'VEHICLE_RC',
    'VEHICLE_INSURANCE',
    'FITNESS_PERMIT',
  ])
  docType!: string;

  @IsString()
  @IsNotEmpty()
  docNumber!: string;

  @IsOptional()
  @IsString()
  docUrl?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;
}

export class DriverOnboardingDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  dob?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  workingCity?: string;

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

  @IsOptional()
  @IsArray()
  @IsEnum(VehicleCategory, { each: true })
  serviceCategories?: VehicleCategory[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DriverDocumentInputDto)
  documents?: DriverDocumentInputDto[];
}

export class UpdateDriverProfileDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  workingCity?: string;

  @IsOptional()
  @IsIn(['en', 'hi', 'ta', 'te', 'kn', 'mr'])
  language?: string;

  @IsOptional()
  @IsString()
  fcmToken?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(VehicleCategory, { each: true })
  serviceCategories?: VehicleCategory[];
}

export class DriverAvailabilityDto {
  @IsBoolean()
  goOnline!: boolean;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsString()
  serviceArea?: string;
}

export class DriverLocationPingDto {
  @IsOptional()
  @IsString()
  driverId?: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(360)
  heading?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50000)
  accuracy?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(200)
  speed?: number;

  @IsOptional()
  @IsISO8601()
  recordedAt?: string;

  @IsOptional()
  @IsBoolean()
  isOnline?: boolean;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @IsBoolean()
  locationSharingEnabled?: boolean;

  @IsOptional()
  @IsString()
  activeTripId?: string;

  @IsOptional()
  @IsNumber()
  etaMinutes?: number;
}

export class AutoAcceptPrefsDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsBoolean()
  consentAccepted?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minTripKm?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxTripKm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minFare?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  maxPickupKm?: number;

  @IsOptional()
  @IsString()
  preferredPickupArea?: string;

  @IsOptional()
  @IsString()
  preferredDropArea?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(VehicleCategory, { each: true })
  vehicleCategories?: VehicleCategory[];

  @IsOptional()
  @IsString()
  preferredWorkingZone?: string;
}

export class RejectRequestDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class StartTripDto {
  @IsString()
  @IsNotEmpty()
  startOtp!: string;
}

export class DriverSupportTicketDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsString()
  @IsNotEmpty()
  subject!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsOptional()
  @IsString()
  evidenceUrl?: string;
}

export class DriverSosDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
