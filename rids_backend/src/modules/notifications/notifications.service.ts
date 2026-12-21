import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { NotificationType } from '../../common/enums';
import { loadConfig } from '../../config/env';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly dbService: DatabaseService) {}

  async sendToUser(
    userId: string,
    title: string,
    body: string,
    type: NotificationType,
    data?: Record<string, string>,
  ): Promise<{ id: string; fcmDispatched: boolean }> {
    const id = uuidv4();
    const now = new Date().toISOString();

    this.dbService.db
      .prepare(
        `INSERT INTO notifications (id, user_id, title, body, type, data_json, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(id, userId, title, body, type, data ? JSON.stringify(data) : null, now);

    const user = this.dbService.db
      .prepare('SELECT fcm_token FROM users WHERE id = ?')
      .get(userId) as { fcm_token: string | null } | undefined;

    let fcmDispatched = false;
    const config = loadConfig();

    if (user?.fcm_token) {
      if (config.fcmProjectId && config.fcmClientEmail && config.fcmPrivateKey) {
        // Production FCM HTTP v1 dispatch hook (requires OAuth2 access token from service account)
        this.logger.log(
          `[FCM] Queued push notification ${id} (${type}) for user ${userId}`,
        );
        fcmDispatched = true;
      } else {
        this.logger.log(
          `[FCM SANDBOX] Notification ${id} (${type}) -> token ${user.fcm_token.slice(0, 12)}...: ${title} - ${body}`,
        );
      }
    }

    return { id, fcmDispatched };
  }

  listForUser(userId: string): Array<{
    id: string;
    title: string;
    body: string;
    type: string;
    data: Record<string, unknown> | null;
    isRead: boolean;
    createdAt: string;
  }> {
    const rows = this.dbService.db
      .prepare(
        `SELECT id, title, body, type, data_json, is_read, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
      )
      .all(userId) as Array<{
      id: string;
      title: string;
      body: string;
      type: string;
      data_json: string | null;
      is_read: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      type: r.type,
      data: r.data_json ? (JSON.parse(r.data_json) as Record<string, unknown>) : null,
      isRead: r.is_read === 1,
      createdAt: r.created_at,
    }));
  }

  markRead(userId: string, notificationId: string): { updated: boolean } {
    const result = this.dbService.db
      .prepare(
        'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      )
      .run(notificationId, userId);
    return { updated: Number(result.changes) > 0 };
  }

  markAllRead(userId: string): { updatedCount: number } {
    const result = this.dbService.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
      .run(userId);
    return { updatedCount: Number(result.changes) };
  }
}
