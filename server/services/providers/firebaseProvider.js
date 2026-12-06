const { initializeApp, getApps, getApp, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const env = require('../../config/env');
const DeviceToken = require('../../models/DeviceToken');

let firebaseApp = null;
let firebaseInitAttempted = false;

const INTERNAL_DATA_KEYS = new Set(['throwOnFailure', 'useTemplate', 'inAppEmitted']);
const RESERVED_FCM_KEYS = new Set(['from', 'notification', 'message_type', 'collapse_key']);

function resetFirebaseApp() {
  firebaseApp = null;
  firebaseInitAttempted = false;
}

function getFirebaseApp() {
  if (firebaseApp) return firebaseApp;
  if (firebaseInitAttempted) return null;
  firebaseInitAttempted = true;

  try {
    let credentialObj = null;
    if (env.firebase.serviceAccountJson) {
      credentialObj = JSON.parse(env.firebase.serviceAccountJson);
    } else if (
      env.firebase.projectId &&
      env.firebase.clientEmail &&
      env.firebase.privateKey
    ) {
      credentialObj = {
        projectId: env.firebase.projectId,
        clientEmail: env.firebase.clientEmail,
        privateKey: env.firebase.privateKey,
      };
    }

    if (!credentialObj) return null;

    firebaseApp = getApps().length
      ? getApp()
      : initializeApp({
          credential: cert(credentialObj),
        });
    return firebaseApp;
  } catch (err) {
    console.warn('[FirebaseProvider] Initialization skipped:', err.message);
    return null;
  }
}

function isFirebaseConfigured() {
  return Boolean(getFirebaseApp());
}

function sanitizeFcmData(rawData = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(rawData)) {
    if (
      INTERNAL_DATA_KEYS.has(k) ||
      RESERVED_FCM_KEYS.has(k) ||
      k.startsWith('google.') ||
      k.startsWith('gcm.') ||
      v === undefined ||
      v === null
    ) {
      continue;
    }
    clean[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
  return clean;
}

/**
 * Validates an FCM registration token via format checks and Firebase dry-run when configured.
 */
async function validateFcmToken(token) {
  if (
    !token ||
    typeof token !== 'string' ||
    !/^[A-Za-z0-9_.:-]{20,4096}$/.test(token.trim())
  ) {
    return { valid: false, reason: 'Token format is invalid' };
  }

  const app = getFirebaseApp();
  if (!app) {
    return { valid: true, dryRunSkipped: true };
  }

  try {
    await getMessaging(app).send({ token: token.trim() }, true); // dryRun = true
    return { valid: true, dryRunSkipped: false };
  } catch (err) {
    return { valid: false, reason: err.message };
  }
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function buildMulticastMessage({ tokenStrings, title, body, link, data }) {
  const safeLink = link || '/notifications';
  const stringData = sanitizeFcmData({
    ...data,
    title,
    body,
    link: safeLink,
    sentAt: String(Date.now()),
  });
  const baseClientUrl = String(env.clientUrl || '').trim().replace(/\/+$/, '');
  const hasHttpsClientUrl = Boolean(baseClientUrl && baseClientUrl.startsWith('https://'));
  const tag = stringData.notificationId ? `elvory-${stringData.notificationId}` : 'elvory-notification';

  return {
    tokens: tokenStrings,
    notification: {
      title,
      body,
    },
    data: stringData,
    android: {
      priority: 'high',
      ttl: 900 * 1000, // 15 min TTL so stale notifications are not dumped hours later
      collapseKey: tag,
      notification: {
        channelId: 'taskflow_default',
        sound: 'default',
        tag,
      },
    },
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: '900',
        Topic: tag,
      },
      notification: {
        title,
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        vibrate: [200, 100, 200],
        tag,
        renotify: false,
        silent: false,
        requireInteraction: false,
        data: { url: safeLink, ...stringData },
      },
      ...(hasHttpsClientUrl
        ? {
            fcmOptions: {
              link: `${baseClientUrl}${safeLink}`,
            },
          }
        : {}),
    },
  };
}

/**
 * Sends FCM push notifications to all active Android and Desktop Web tokens for a user.
 */
async function sendFcmToUser({ userId, title, body, link = '/notifications', data = {} }) {
  const tokens = await DeviceToken.find({ user: userId, isActive: true });
  if (!tokens.length) {
    return {
      status: 'skipped',
      providerMessageId: '',
      error: 'No active FCM device tokens registered',
      results: [],
    };
  }

  const app = getFirebaseApp();
  if (!app) {
    return {
      status: 'skipped',
      providerMessageId: '',
      error: 'Firebase Admin credentials not configured',
      results: [],
    };
  }

  try {
    const results = [];
    const invalidTokens = [];
    const transientFailIds = [];
    const validIds = [];
    let successCount = 0;
    let failureCount = 0;

    // FCM sendEachForMulticast supports up to 500 tokens per batch
    for (let i = 0; i < tokens.length; i += 500) {
      const batch = tokens.slice(i, i + 500);
      const message = buildMulticastMessage({
        tokenStrings: batch.map((t) => t.token),
        title,
        body,
        link,
        data,
      });

      const response = await getMessaging(app).sendEachForMulticast(message);
      successCount += response.successCount || 0;
      failureCount += response.failureCount || 0;

      response.responses.forEach((resp, idx) => {
        const tokenDoc = batch[idx];
        if (resp.success) {
          validIds.push(tokenDoc._id);
          results.push({
            tokenId: tokenDoc._id,
            platform: tokenDoc.platform,
            status: 'sent',
            messageId: resp.messageId || '',
          });
        } else {
          const code = resp.error?.code || '';
          if (INVALID_TOKEN_CODES.has(code) || (tokenDoc.failureCount || 0) + 1 >= 5) {
            invalidTokens.push(tokenDoc._id);
          } else {
            transientFailIds.push(tokenDoc._id);
          }
          results.push({
            tokenId: tokenDoc._id,
            platform: tokenDoc.platform,
            status: 'failed',
            errorCode: code,
            error: resp.error?.message || 'FCM send error',
          });
        }
      });
    }

    if (validIds.length) {
      await DeviceToken.updateMany(
        { _id: { $in: validIds } },
        { $set: { lastUsedAt: new Date(), failureCount: 0 } }
      );
    }

    if (transientFailIds.length) {
      await DeviceToken.updateMany(
        { _id: { $in: transientFailIds } },
        { $inc: { failureCount: 1 } }
      );
    }

    if (invalidTokens.length) {
      await DeviceToken.updateMany(
        { _id: { $in: invalidTokens } },
        { $set: { isActive: false, invalidatedAt: new Date() }, $inc: { failureCount: 1 } }
      );
    }

    const firstSuccess = results.find((r) => r.status === 'sent');
    if (successCount > 0) {
      return {
        status: 'sent',
        providerMessageId: firstSuccess?.messageId || '',
        error: failureCount > 0 ? `${failureCount} device(s) failed` : '',
        results,
      };
    }

    const firstFail = results[0];
    return {
      status: 'failed',
      providerMessageId: '',
      errorCode: firstFail?.errorCode || '',
      error: firstFail?.error || 'All FCM deliveries failed',
      results,
    };
  } catch (err) {
    return {
      status: 'failed',
      providerMessageId: '',
      errorCode: err.code || '',
      error: err.message,
      results: [],
    };
  }
}

module.exports = {
  getFirebaseApp,
  resetFirebaseApp,
  isFirebaseConfigured,
  validateFcmToken,
  buildMulticastMessage,
  sanitizeFcmData,
  sendFcmToUser,
};
