/**
 * Unified permission utility for RADFLOW Enterprise PWA.
 * Manages HTML5 Notification permission gates and Web Vibration capability binding.
 */
export async function requestPwaPermissions(): Promise<{
  notifications: NotificationPermission;
  vibrateSupported: boolean;
}> {
  if (typeof window === 'undefined') {
    return { notifications: 'default', vibrateSupported: false };
  }

  const vibrateSupported = 'vibrate' in navigator;
  let notifications: NotificationPermission = 'default';

  try {
    if ('Notification' in window) {
      notifications = await Notification.requestPermission();
      console.log(`[PWA Permissions] HTML5 Notification permission state: ${notifications}`);
    } else {
      console.warn('[PWA Permissions] HTML5 Notifications not supported in this browser environment.');
    }
  } catch (err) {
    console.error('[PWA Permissions] Error requesting Notification permission:', err);
  }

  if (vibrateSupported) {
    console.log('[PWA Permissions] Hardware vibration engine detected and ready.');
  } else {
    console.warn('[PWA Permissions] Hardware vibration API is not supported on this platform.');
  }

  return {
    notifications,
    vibrateSupported,
  };
}
