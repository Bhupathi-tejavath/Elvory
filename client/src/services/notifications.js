import api from './api';
import {
  detectDeviceMetadata,
  getCurrentFcmTokenIfGranted,
  getNotificationPermissionState,
  isFirebaseClientConfigured,
  requestFcmDeviceToken,
} from './firebase';

const recentlyDisplayedTags = new Set();

function rememberTag(tag) {
  if (!tag) return true;
  if (recentlyDisplayedTags.has(tag)) return false;
  recentlyDisplayedTags.add(tag);
  if (recentlyDisplayedTags.size > 100) {
    const oldest = recentlyDisplayedTags.values().next().value;
    recentlyDisplayedTags.delete(oldest);
  }
  return true;
}

/**
 * Displays a native OS / device status-bar notification (via Service Worker for Android PWA support,
 * falling back to window.Notification on desktop browsers).
 */
export async function showDeviceNotification({ title, body = '', link = '/notifications', tag }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  if (!title) return false;

  const dedupTag = tag || `elvory-${title}-${Date.now()}`;
  if (tag && !rememberTag(dedupTag)) {
    return false;
  }

  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [200, 100, 200],
    tag: dedupTag,
    renotify: false,
    silent: false,
    data: { url: link || '/notifications' },
  };

  try {
    if ('serviceWorker' in navigator) {
      let reg = await navigator.serviceWorker.getRegistration('/');
      if (!reg?.active) {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
        ]).catch(() => null);
      }
      if (reg?.active && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to standard Notification constructor below
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      try {
        window.focus();
        if (link) window.location.assign(link);
      } catch {
        // ignore
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Requests browser/device notification permission and registers FCM token when configured.
 */
export async function enableDeviceNotifications() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('This browser does not support system notifications.');
  }

  if (isFirebaseClientConfigured()) {
    const { token, platform, deviceName } = await requestFcmDeviceToken();
    await api.post('/notifications/devices', { token, platform, deviceName });
    return { mode: 'fcm', permission: getNotificationPermissionState() };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }
  return { mode: 'browser', permission };
}

/**
 * Silently syncs an already-granted FCM token with the backend once per session.
 */
export async function syncGrantedPushToken(userId) {
  if (!userId || getNotificationPermissionState() !== 'granted') return false;
  if (!isFirebaseClientConfigured()) return false;

  const token = await getCurrentFcmTokenIfGranted();
  if (!token) return false;

  const cacheKey = `elvory_fcm_synced_${userId}`;
  try {
    if (sessionStorage.getItem(cacheKey) === token) return true;
  } catch {
    // ignore storage access errors
  }

  const meta = detectDeviceMetadata();
  await api.post('/notifications/devices', { token, ...meta });
  try {
    sessionStorage.setItem(cacheKey, token);
  } catch {
    // ignore
  }
  return true;
}
