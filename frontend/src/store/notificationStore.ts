import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { SystemNotification } from '../domain/models/notification';
import { notificationRepository } from '../data/repositories/notificationRepository';

interface NotificationState {
  notifications: SystemNotification[];
  unreadCount: number;
  isLoading: boolean;
  error: string | null;
  deviceRegistered: boolean;
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  addNotification: (notification: Partial<SystemNotification> & { title: string; message: string }) => void;
  registerDeviceToken: (fcmToken: string, platform?: string, deviceName?: string) => Promise<void>;
  triggerTestAlert: () => Promise<void>;
  acknowledgeNotification: (id: string, action: 'Accept' | 'Reject', reason?: string) => Promise<void>;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isLoading: false,
  error: null,
  deviceRegistered: false,

  fetchNotifications: async () => {
    try {
      const token = useAuthStore.getState().accessToken;
      if (!token) return;

      const fetchedList = await notificationRepository.fetchNotifications(token);

      if (Array.isArray(fetchedList) && fetchedList.length > 0) {
        set((state) => {
          // Smart merge: index by ID, preserving any recent in-memory items
          const map = new Map<string, SystemNotification>();

          // First populate with previous state items
          for (const item of state.notifications) {
            map.set(item.id, item);
          }

          // Then update/insert with freshly fetched backend items
          for (const item of fetchedList) {
            map.set(item.id, item);
          }

          const merged = Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

          const unreadCount = merged.filter((n) => !n.isRead).length;
          return { notifications: merged, unreadCount, isLoading: false, error: null };
        });
      } else {
        set({ isLoading: false });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching notifications';
      set({ isLoading: false, error: errMsg });
    }
  },

  markAsRead: async (id) => {
    try {
      const token = useAuthStore.getState().accessToken;
      await notificationRepository.markAsRead(token, id);

      set((state) => {
        const notifications = state.notifications.map((n) =>
          n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n
        );
        const unreadCount = notifications.filter((n) => !n.isRead).length;
        return { notifications, unreadCount };
      });
    } catch (err) {
      console.error('[NotificationStore] markAsRead error:', err);
      // Fallback local update
      set((state) => {
        const notifications = state.notifications.map((n) =>
          n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n
        );
        const unreadCount = notifications.filter((n) => !n.isRead).length;
        return { notifications, unreadCount };
      });
    }
  },

  markAllAsRead: async () => {
    const { notifications } = get();
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;

    try {
      const token = useAuthStore.getState().accessToken;
      await notificationRepository.markAllAsRead(token, unreadIds);

      set((state) => {
        const notifications = state.notifications.map((n) => ({
          ...n,
          isRead: true,
          readAt: new Date().toISOString(),
        }));
        return { notifications, unreadCount: 0 };
      });
    } catch (err) {
      console.error('[NotificationStore] markAllAsRead error:', err);
      // Fallback
      set((state) => {
        const notifications = state.notifications.map((n) => ({
          ...n,
          isRead: true,
          readAt: new Date().toISOString(),
        }));
        return { notifications, unreadCount: 0 };
      });
    }
  },

  addNotification: (notification) => {
    const id = notification.id || `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    const newNotif: SystemNotification = {
      id,
      title: notification.title,
      message: notification.message,
      type: notification.type || 'info',
      isRead: notification.isRead ?? false,
      createdAt: notification.createdAt || new Date().toISOString(),
      readAt: notification.readAt || null,
      payload: notification.payload || null,
      category: notification.category || null,
    };

    set((state) => {
      // Deduplicate: check if item with matching ID or content already exists
      const existingIdx = state.notifications.findIndex(
        (n) =>
          n.id === id ||
          (n.title === newNotif.title &&
            n.message === newNotif.message &&
            Math.abs(new Date(n.createdAt).getTime() - new Date(newNotif.createdAt).getTime()) < 3000)
      );

      let updatedList: SystemNotification[];
      if (existingIdx >= 0) {
        updatedList = [...state.notifications];
        updatedList[existingIdx] = { ...updatedList[existingIdx], ...newNotif };
      } else {
        updatedList = [newNotif, ...state.notifications];
      }

      const unreadCount = updatedList.filter((n) => !n.isRead).length;
      return { notifications: updatedList, unreadCount };
    });
  },

  registerDeviceToken: async (fcmToken, platform = 'Web', deviceName = 'Browser') => {
    try {
      const token = useAuthStore.getState().accessToken;
      await notificationRepository.registerDeviceToken(token, fcmToken, platform, deviceName);
      set({ deviceRegistered: true });
    } catch (err) {
      console.warn('[NotificationStore] Device registration error (using mock success):', err);
      set({ deviceRegistered: true });
    }
  },

  triggerTestAlert: async () => {
    try {
      const token = useAuthStore.getState().accessToken;
      await notificationRepository.triggerTestAlert(token);
    } catch (err) {
      console.error('[NotificationStore] triggerTestAlert error:', err);
      throw err;
    }
  },

  acknowledgeNotification: async (id, action, reason) => {
    try {
      const token = useAuthStore.getState().accessToken;
      await notificationRepository.acknowledgeNotification(token, id, action, reason);

      set((state) => {
        const notifications = state.notifications.map((n) =>
          n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n
        );
        const unreadCount = notifications.filter((n) => !n.isRead).length;
        return { notifications, unreadCount };
      });
    } catch (err) {
      console.error('[NotificationStore] acknowledgeNotification error:', err);
      throw err;
    }
  },
}));
