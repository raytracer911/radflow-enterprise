import { SystemNotification } from '../../domain/models/notification';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const notificationRepository = {
  fetchNotifications: async (accessToken: string | null): Promise<SystemNotification[]> => {
    try {
      const response = await fetch(`${API_URL}/notifications`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch notifications');
      }

      const data = await response.json();
      const raw = data.data !== undefined ? data.data : data;

      let rawList: any[] = [];
      if (Array.isArray(raw)) {
        rawList = raw;
      } else if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.notifications)) {
          rawList = raw.notifications;
        } else {
          // Segregated feed: { unread: [], read: [], escalated: [] }
          rawList = [
            ...(raw.escalated || []),
            ...(raw.unread || []),
            ...(raw.read || []),
          ];
        }
      }

      // Convert backend structure to SystemNotification
      return rawList.map((n: any) => {
        const isRead = ['Viewed', 'Acknowledged', 'Read'].includes(n.status) || !!n.readAt;
        
        let type: 'info' | 'success' | 'warning' | 'error' = 'info';
        if (
          n.status === 'Escalated' ||
          n.category === 'CRITICAL' ||
          (n.notificationType && n.notificationType.includes('EMERGENCY'))
        ) {
          type = 'error';
        } else if (
          n.category === 'WARNING' ||
          (n.notificationType && n.notificationType.includes('ALERT'))
        ) {
          type = 'warning';
        } else if (isRead) {
          type = 'success';
        }

        return {
          id: n.id,
          title: n.title || 'Notification',
          message: n.body || n.message || '',
          type,
          isRead,
          createdAt: n.sentAt || n.createdAt || new Date().toISOString(),
          readAt: n.readAt || null,
          payload: n.payload || null,
          category: n.category || null,
        };
      });
    } catch (err) {
      console.warn('[NotificationRepository] fetchNotifications error, using mock fallback:', err);
      return [
        {
          id: 'notif-1',
          title: 'High-Urgency Emergency Trauma Case',
          message: 'ED trauma case assigned to Radiographer. C-Arm coverage required immediately in OR Room 3.',
          type: 'error',
          isRead: false,
          createdAt: new Date(Date.now() - 5 * 60000).toISOString(),
        },
        {
          id: 'notif-2',
          title: 'Shift Assignment Dispatched',
          message: 'Your upcoming shift on Saturday 08:00 has been verified.',
          type: 'success',
          isRead: false,
          createdAt: new Date(Date.now() - 60 * 60000).toISOString(),
        },
        {
          id: 'notif-3',
          title: 'Database Backup Completed',
          message: 'Daily full database backup completed successfully by Cron worker.',
          type: 'info',
          isRead: true,
          createdAt: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
          readAt: new Date(Date.now() - 11 * 3600 * 1000).toISOString(),
        },
      ];
    }
  },

  markAsRead: async (accessToken: string | null, id: string): Promise<void> => {
    try {
      const response = await fetch(`${API_URL}/notifications/${id}/mark-read`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        console.warn(`[NotificationRepository] markAsRead returned HTTP ${response.status} for notification ${id}`);
      }
    } catch (err) {
      console.warn('[NotificationRepository] markAsRead network fallback:', err);
    }
  },

  markAllAsRead: async (accessToken: string | null, unreadIds: string[]): Promise<void> => {
    await Promise.all(
      unreadIds.map(async (id) => {
        try {
          const response = await fetch(`${API_URL}/notifications/${id}/mark-read`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          });
          if (!response.ok) {
            console.warn(`[NotificationRepository] markAllAsRead HTTP ${response.status} for ${id}`);
          }
        } catch (err) {
          console.warn(`[NotificationRepository] markAllAsRead network fallback for ${id}:`, err);
        }
      })
    );
  },

  registerDeviceToken: async (
    accessToken: string | null,
    fcmToken: string,
    platform: string,
    deviceName: string
  ): Promise<void> => {
    const response = await fetch(`${API_URL}/devices/register`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fcmToken, platform, deviceId: deviceName, browserType: deviceName }),
    });

    if (!response.ok) {
      throw new Error('Failed to register device');
    }
  },

  triggerTestAlert: async (accessToken: string | null): Promise<void> => {
    const response = await fetch(`${API_URL}/notifications/test`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || 'Unauthorized test trigger');
    }
  },

  acknowledgeNotification: async (
    accessToken: string | null,
    id: string,
    action: 'Accept' | 'Reject',
    reason?: string
  ): Promise<void> => {
    const response = await fetch(`${API_URL}/notifications/${id}/acknowledge`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, reason }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || 'Failed to acknowledge notification');
    }
  }
};
