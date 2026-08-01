// Scripts for firebase-messaging-sw.js
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

// Initialize the Firebase app in the service worker.
// Using generic configuration that works with the dummy fallback keys.
firebase.initializeApp({
  apiKey: 'mock-api-key-value-radflow-enterprise',
  authDomain: 'radflow-enterprise.firebaseapp.com',
  projectId: 'radflow-enterprise',
  storageBucket: 'radflow-enterprise.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef123456',
});

const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message: ', payload);
  
  const notificationTitle = payload.notification?.title || 'Trauma Alert';
  const notificationOptions = {
    body: payload.notification?.body || 'New operational updates are available.',
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    data: payload.data || {},
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

// Handle notification click to focus or open the dashboard
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Find active dashboard tab and focus it if it exists
      for (const client of clientList) {
        if (client.url.includes('/dashboard') && 'focus' in client) {
          return client.focus();
        }
      }
      // Otherwise open a new dashboard tab
      if (clients.openWindow) {
        return clients.openWindow('/dashboard');
      }
    })
  );
});
