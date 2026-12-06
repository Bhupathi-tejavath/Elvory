const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

const FCM_VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';

let firebaseSdksPromise = null;

async function loadFirebaseSdks() {
  if (!firebaseSdksPromise) {
    firebaseSdksPromise = Promise.all([
      import('firebase/app'),
      import('firebase/messaging'),
    ]).then(([appMod, messagingMod]) => ({
      initializeApp: appMod.initializeApp,
      getApps: appMod.getApps,
      getMessaging: messagingMod.getMessaging,
      getToken: messagingMod.getToken,
      deleteToken: messagingMod.deleteToken,
      onMessage: messagingMod.onMessage,
      isSupported: messagingMod.isSupported,
    }));
  }
  return firebaseSdksPromise;
}

export function isFirebaseClientConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      firebaseConfig.messagingSenderId &&
      firebaseConfig.appId &&
      FCM_VAPID_KEY
  );
}

export function getNotificationPermissionState() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function detectDeviceMetadata() {
  const ua = navigator.userAgent || '';
  const isAndroid = /android/i.test(ua);
  const platform = isAndroid ? 'android' : 'web';
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  return {
    platform,
    deviceName: isAndroid ? `Android (${browser})` : `Desktop (${browser})`,
  };
}

function getFirebaseClientApp(initializeApp, getApps) {
  if (!isFirebaseClientConfigured()) return null;
  return getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
}

/**
 * Requests notification permission, registers Firebase Messaging SW with env config,
 * and retrieves the FCM device registration token for Android or Desktop browser.
 */
export async function requestFcmDeviceToken() {
  if (!isFirebaseClientConfigured()) {
    throw new Error(
      'Firebase client env vars (VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID, VITE_FIREBASE_VAPID_KEY) are not configured.'
    );
  }

  const { initializeApp, getApps, getMessaging, getToken, isSupported } = await loadFirebaseSdks();
  const supported = await isSupported();
  if (!supported || !('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('Firebase Cloud Messaging is not supported in this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Browser notification permission was denied.');
  }

  const qs = new URLSearchParams(firebaseConfig).toString();
  const registration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${qs}`, {
    scope: '/firebase-cloud-messaging-push-scope',
  });

  const app = getFirebaseClientApp(initializeApp, getApps);
  const messaging = getMessaging(app);
  const token = await getToken(messaging, {
    vapidKey: FCM_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    throw new Error('Could not obtain FCM registration token.');
  }

  return { token, ...detectDeviceMetadata() };
}

export async function subscribeForegroundFcm(handler) {
  if (!isFirebaseClientConfigured()) return () => {};
  const { initializeApp, getApps, getMessaging, onMessage, isSupported } = await loadFirebaseSdks();
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};

  const app = getFirebaseClientApp(initializeApp, getApps);
  const messaging = getMessaging(app);
  return onMessage(messaging, (payload) => {
    handler?.(payload);
  });
}

export async function getCurrentFcmTokenIfGranted() {
  if (!isFirebaseClientConfigured()) return null;
  if (getNotificationPermissionState() !== 'granted') return null;
  const { initializeApp, getApps, getMessaging, getToken, isSupported } = await loadFirebaseSdks();
  const supported = await isSupported().catch(() => false);
  if (!supported || !('serviceWorker' in navigator)) return null;

  const qs = new URLSearchParams(firebaseConfig).toString();
  const registration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${qs}`, {
    scope: '/firebase-cloud-messaging-push-scope',
  });
  const app = getFirebaseClientApp(initializeApp, getApps);
  const messaging = getMessaging(app);
  return getToken(messaging, {
    vapidKey: FCM_VAPID_KEY,
    serviceWorkerRegistration: registration,
  }).catch(() => null);
}

export async function revokeCurrentFcmToken() {
  if (!isFirebaseClientConfigured()) return false;
  const { initializeApp, getApps, getMessaging, deleteToken, isSupported } = await loadFirebaseSdks();
  const supported = await isSupported().catch(() => false);
  if (!supported) return false;
  const app = getFirebaseClientApp(initializeApp, getApps);
  const messaging = getMessaging(app);
  return deleteToken(messaging).catch(() => false);
}
