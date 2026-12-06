/* eslint-disable no-undef */
try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
} catch {
  // Network/CDN offline: fall back to native Web Push handler below
}

const params = new URLSearchParams(self.location.search);
const firebaseConfig = {
  apiKey: params.get('apiKey') || '',
  authDomain: params.get('authDomain') || '',
  projectId: params.get('projectId') || '',
  storageBucket: params.get('storageBucket') || '',
  messagingSenderId: params.get('messagingSenderId') || '',
  appId: params.get('appId') || '',
};

if (
  typeof firebase !== 'undefined' &&
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.messagingSenderId &&
  firebaseConfig.appId
) {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  // Fired for background / closed-tab messages when FCM delivers data payloads
  // or when the browser delegates notification display to the service worker.
  messaging.onBackgroundMessage(async (payload) => {
    if (payload.notification) {
      // Browser FCM SDK displays notification payloads automatically when present
      return;
    }
    const sentAt = Number(payload.data?.sentAt || 0);
    if (sentAt && Date.now() - sentAt > 15 * 60 * 1000) {
      return;
    }
    const title = payload.data?.title || 'Elvory Notification';
    const notifId = payload.data?.notificationId;
    const tag = notifId ? `elvory-${notifId}` : 'elvory-notification';

    // Skip if already displayed on this device by the active app window
    if (notifId && self.registration?.getNotifications) {
      const existing = await self.registration.getNotifications({ tag }).catch(() => []);
      if (existing.length > 0) return;
    }

    const options = {
      body: payload.data?.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      vibrate: [200, 100, 200],
      renotify: false,
      data: { url: payload.data?.link || '/notifications' },
      tag,
    };
    await self.registration.showNotification(title, options);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawUrl = data.url || data.link || data.FCM_MSG?.data?.link || '/notifications';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          if ('navigate' in client) client.navigate(targetUrl);
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});
