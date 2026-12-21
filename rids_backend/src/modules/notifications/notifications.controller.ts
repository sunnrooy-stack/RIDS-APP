import {
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/auth.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@Req() req: { user: AuthenticatedUser }) {
    const items = this.notificationsService.listForUser(req.user.userId);
    const unreadCount = items.filter((i) => !i.isRead).length;
    return { notifications: items, unreadCount };
  }

  @Patch(':id/read')
  markRead(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.notificationsService.markRead(req.user.userId, id);
  }

  @Post('read-all')
  markAllRead(@Req() req: { user: AuthenticatedUser }) {
    return this.notificationsService.markAllRead(req.user.userId);
  }
}
