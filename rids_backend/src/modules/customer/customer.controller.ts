import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import {
  AddEmergencyContactDto,
  CompleteProfileDto,
  SavePlaceDto,
  UpdateProfileDto,
} from './customer.dto';
import { CustomerService } from './customer.service';

@Controller('customer')
@UseGuards(JwtAuthGuard)
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Get('profile')
  getProfile(@Req() req: { user: AuthenticatedUser }) {
    return this.customerService.getProfile(req.user.userId);
  }

  @Post('profile')
  completeProfile(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: CompleteProfileDto,
  ) {
    return this.customerService.completeProfile(req.user.userId, dto);
  }

  @Patch('profile')
  updateProfile(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: UpdateProfileDto,
  ) {
    return this.customerService.updateProfile(req.user.userId, dto);
  }

  @Get('saved-places')
  getSavedPlaces(@Req() req: { user: AuthenticatedUser }) {
    return { places: this.customerService.getSavedPlaces(req.user.userId) };
  }

  @Post('saved-places')
  savePlace(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: SavePlaceDto,
  ) {
    return this.customerService.savePlace(req.user.userId, dto);
  }

  @Delete('saved-places/:id')
  deleteSavedPlace(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.customerService.deleteSavedPlace(req.user.userId, id);
  }

  @Get('emergency-contacts')
  getEmergencyContacts(@Req() req: { user: AuthenticatedUser }) {
    return {
      contacts: this.customerService.getEmergencyContacts(req.user.userId),
    };
  }

  @Post('emergency-contacts')
  addEmergencyContact(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: AddEmergencyContactDto,
  ) {
    return this.customerService.addEmergencyContact(req.user.userId, dto);
  }

  @Delete('emergency-contacts/:id')
  deleteEmergencyContact(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.customerService.deleteEmergencyContact(req.user.userId, id);
  }
}
