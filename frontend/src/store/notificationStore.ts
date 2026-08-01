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
  addNotification: (notification: Omit<SystemNotification, 'id' | 'createdAt' | 'isRead'>) => void;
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
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const mappedList = await notificationRepository.fetchNotifications(token);
      const unreadCount = mappedList.filter((n) => !n.isRead).length;

      set({ notifications: mappedList, unreadCount, isLoading: false });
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
      // Fallback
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
    const newNotif: SystemNotification = {
      ...notification,
      id: `notif-${Math.random().toString(36).substr(2, 9)}`,
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      notifications: [newNotif, ...state.notifications],
      unreadCount: state.unreadCount + 1,
    }));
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
