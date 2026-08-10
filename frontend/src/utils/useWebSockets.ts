import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useAssignmentStore } from '@/store/assignmentStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useAlertAudio } from '@/utils/useAlertAudio';

export function useWebSockets() {
  const { user } = useAuthStore();
  const { playAlert } = useAlertAudio();
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const useLocalhostRef = useRef<boolean>(true);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.onopen = null;
        socketRef.current.onmessage = null;
        socketRef.current.onerror = null;
        socketRef.current.onclose = null;
        socketRef.current.close();
      }
      return;
    }

    const connect = () => {
      let wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3001/ws';
      if (wsUrl.startsWith('http://')) {
        wsUrl = wsUrl.replace('http://', 'ws://');
      } else if (wsUrl.startsWith('https://')) {
        wsUrl = wsUrl.replace('https://', 'wss://');
      }

      // Alternate between localhost and 127.0.0.1 to avoid local loopback IPv4/IPv6 mismatch issues
      if (!useLocalhostRef.current) {
        wsUrl = wsUrl.replace('localhost', '127.0.0.1');
      } else {
        wsUrl = wsUrl.replace('127.0.0.1', 'localhost');
      }

      if (!wsUrl.endsWith('/ws')) {
        wsUrl = wsUrl.replace(/\/$/, '') + '/ws';
      }
      console.log(`[WebSocket] Connecting to: ${wsUrl}`);
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        console.log('Real-time sync WebSocket connected');
        window.dispatchEvent(new CustomEvent('ws_status_changed', { detail: { connected: true } }));
      };

      ws.onmessage = (messageEvent) => {
        try {
          const { event, data } = JSON.parse(messageEvent.data);
          console.log('WS Event received:', event, data);

          if (event === 'assignment_updated') {
            useAssignmentStore.getState().fetchAssignments();
            window.dispatchEvent(new CustomEvent('assignment_updated', { detail: data }));
          } else if (event === 'leave_requested' || event === 'leave_created' || event === 'leave_updated' || event === 'leave_status_changed') {
            window.dispatchEvent(new CustomEvent('leave_updated', { detail: data }));
          } else if (event === 'shift_updated' || event === 'shift_assigned' || event === 'shift_published') {
            window.dispatchEvent(new CustomEvent('shift_updated', { detail: data }));
          } else if (event === 'emergency_request_updated') {
            window.dispatchEvent(new CustomEvent('emergency_request_updated', { detail: data }));
          } else if (event === 'theatre_request_updated') {
            window.dispatchEvent(new CustomEvent('theatre_request_updated', { detail: data }));
          } else if (event === 'integration_telemetry') {
            window.dispatchEvent(new CustomEvent('integration_telemetry', { detail: data }));
          } else if (event === 'system_health') {
            window.dispatchEvent(new CustomEvent('system_health', { detail: data }));
          } else if (
            event === 'notification_sent' ||
            event === 'notification_created' ||
            event === 'Notification Created' ||
            event === 'notification_updated' ||
            event === 'Notification Updated' ||
            event === 'escalation_triggered' ||
            event === 'Escalation Triggered'
          ) {
            if (data && (!data.userId || data.userId === user.id)) {
              const notifType = (data.notificationType || data.eventType || data.category || data.priority || '').toUpperCase();
              let priority: 'emergency' | 'high' | 'info' = 'info';

              if (
                notifType.includes('EMERGENCY') ||
                notifType.includes('TRAUMA') ||
                notifType.includes('CRITICAL') ||
                notifType.includes('ESCALAT')
              ) {
                priority = 'emergency';
              } else if (
                notifType.includes('ASSIGNMENT') ||
                notifType.includes('THEATRE') ||
                notifType.includes('C-ARM') ||
                notifType.includes('CARM') ||
                notifType.includes('LEAVE') ||
                notifType.includes('SHIFT') ||
                notifType.includes('WARNING') ||
                notifType.includes('HIGH')
              ) {
                priority = 'high';
              }

              // Play audio and trigger vibration
              if (priority === 'emergency' || priority === 'high') {
                playAlert(priority);
              } else {
                const sound = user.soundEnabled !== false && (user as any).sound_enabled !== false;
                if (sound) {
                  playAlert('info');
                }
              }

              useNotificationStore.getState().addNotification({
                id: data.id,
                title: data.title || 'Notification',
                message: data.body || data.message || '',
                type: priority === 'emergency' ? 'error' : priority === 'high' ? 'warning' : 'info',
                createdAt: data.sentAt || data.createdAt || new Date().toISOString(),
                payload: data.payload,
                category: data.category || notifType,
              });
              // Debounce backend sync without discarding local item
              setTimeout(() => {
                useNotificationStore.getState().fetchNotifications();
              }, 600);
              window.dispatchEvent(new CustomEvent('notification_sent', { detail: data }));
            }
          }
        } catch (err) {
          console.error('Error parsing WS message:', err);
        }
      };

      ws.onclose = () => {
        console.log('Real-time sync WebSocket disconnected, scheduling reconnect...');
        window.dispatchEvent(new CustomEvent('ws_status_changed', { detail: { connected: false } }));
        reconnectTimeoutRef.current = setTimeout(() => {
          if (user) {
            connect();
          }
        }, 3000);
      };

      ws.onerror = (err) => {
        console.warn(`[WebSocket] Connection notice on ${wsUrl}:`, err);
        useLocalhostRef.current = !useLocalhostRef.current;
        window.dispatchEvent(new CustomEvent('ws_status_changed', { detail: { connected: false } }));
        ws.close();
      };
    };

    connect();

    return () => {
      if (socketRef.current) {
        socketRef.current.onopen = null;
        socketRef.current.onmessage = null;
        socketRef.current.onerror = null;
        socketRef.current.onclose = null;
        socketRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [user, playAlert]);
}
