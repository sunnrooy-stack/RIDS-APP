import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { VehicleCategory } from '../../common/enums';
import { AdminRole } from './admin.rbac';

export class AdminLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class AdminMfaVerifyDto {
  @IsString()
  @IsNotEmpty()
  mfaToken!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;
}

export class AdminRefreshDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class RequestPasswordResetDto {
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @IsNotEmpty()
  newPassword!: string;
}

export class CreateAdminUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;

  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsEnum(AdminRole)
  role!: AdminRole;

  @IsOptional()
  @IsString()
  assignedCity?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

export class UpdateAdminUserDto {
  @IsOptional()
  @IsEnum(AdminRole)
  role?: AdminRole;

  @IsOptional()
  @IsString()
  assignedCity?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AdminActionReasonDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class VerifyDriverAdminDto {
  @IsIn(['APPROVED', 'REJECTED', 'PENDING', 'EXPIRED', 'UNDER_REVIEW'])
  status!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpsertFareConfigDto {
  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsEnum(VehicleCategory)
  vehicleCategory!: VehicleCategory;

  @IsNumber()
  @Min(0)
  baseFare!: number;

  @IsNumber()
  @Min(0)
  perKm!: number;

  @IsNumber()
  @Min(0)
  perMin!: number;

  @IsNumber()
  @Min(0)
  minFare!: number;

  @IsOptional()
  @IsNumber()
  waitingFee?: number;

  @IsOptional()
  @IsNumber()
  cancellationFee?: number;

  @IsOptional()
  @IsNumber()
  nightChargePercent?: number;

  @IsOptional()
  @IsNumber()
  peakMultiplier?: number;

  @IsOptional()
  @IsNumber()
  taxPercent?: number;

  @IsOptional()
  @IsNumber()
  customerDiscountPercent?: number;

  @IsOptional()
  @IsNumber()
  platformFeePercent?: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpsertCityDto {
  @IsString()
  @IsNotEmpty()
  state!: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsArray()
  @IsString({ each: true })
  serviceZones!: string[];

  @IsString()
  @IsNotEmpty()
  pinCodes!: string;

  @IsArray()
  @IsEnum(VehicleCategory, { each: true })
  availableCategories!: VehicleCategory[];

  @IsOptional()
  @IsBoolean()
  regulatoryVerified?: boolean;

  @IsOptional()
  @IsIn(['ACTIVE', 'PAUSED'])
  operatingStatus?: 'ACTIVE' | 'PAUSED';

  @IsOptional()
  @IsString()
  licenceNumber?: string;

  @IsOptional()
  @IsString()
  supportPhone?: string;
}

export class UpsertSubscriptionPlanDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsNumber()
  @Min(0)
  priceInr!: number;

  @IsNumber()
  @Min(1)
  durationDays!: number;

  @IsNumber()
  @Min(0)
  platformFeePercent!: number;

  @IsArray()
  @IsString({ each: true })
  features!: string[];

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpsertCouponDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsIn(['PERCENTAGE', 'FLAT'])
  discountType!: string;

  @IsNumber()
  @Min(1)
  discountValue!: number;

  @IsNumber()
  @Min(1)
  maxDiscount!: number;

  @IsNumber()
  @Min(0)
  minBookingAmount!: number;

  @IsOptional()
  @IsArray()
  @IsEnum(VehicleCategory, { each: true })
  vehicleCategories?: VehicleCategory[];

  @IsOptional()
  @IsString()
  city?: string;

  @IsString()
  @IsNotEmpty()
  expiresAt!: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateAnnouncementDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsIn(['ALL_CUSTOMERS', 'ALL_DRIVERS', 'CITY', 'VEHICLE_CATEGORY'])
  targetAudience!: string;

  @IsOptional()
  @IsString()
  targetCity?: string;

  @IsOptional()
  @IsString()
  targetCategory?: string;

  @IsIn(['PUSH', 'IN_APP', 'BOTH'])
  channel!: string;
}

export class CreateComplianceDto {
  @IsString()
  @IsNotEmpty()
  state!: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsOptional()
  @IsString()
  licenceNumber?: string;

  @IsOptional()
  @IsString()
  grantDate?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;

  @IsIn([
    'NOT_STARTED',
    'PENDING',
    'UNDER_REVIEW',
    'APPROVED',
    'EXPIRING',
    'EXPIRED',
  ])
  status!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
