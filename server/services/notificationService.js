const env = require('../config/env');
const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const NotificationLog = require('../models/NotificationLog');
const User = require('../models/User');
const { sendEmail, wrapEmailLayout, escapeHtml } = require('./emailService');
const { sendFcmToUser } = require('./providers/firebaseProvider');
const { emitToUser } = require('../sockets/socketManager');
const { enqueueNotificationDelivery, hasActiveNotificationWorkers } = require('../queues/notificationQueue');

const CHANNEL_TO_PROVIDER = {
  in_app: 'socket_io',
  email: 'nodemailer',
  push: 'fcm',
};

/**
 * Ensures a NotificationPreference document exists for the given user.
 */
async function ensurePreferences(userId, timezone = 'UTC') {
  let pref = await NotificationPreference.findOne({ user: userId });
  if (!pref) {
    pref = await NotificationPreference.create({ user: userId, timezone });
  }
  return pref;
}

/**
 * Resolves consented channels for a user & event, never returning channels without permission.
 */
function resolveConsentedChannels(pref, _user, type, forcedChannels = null) {
  if (
    type !== 'test_notification' &&
    pref.events &&
    Object.prototype.hasOwnProperty.call(pref.events, type) &&
    !pref.events[type]
  ) {
    return [];
  }

  const candidateList =
    forcedChannels && forcedChannels.length ? forcedChannels : ['in_app', 'email', 'push'];

  const allowed = [];
  for (const ch of candidateList) {
    if (ch === 'in_app' && pref.channels?.inApp !== false) {
      allowed.push('in_app');
    } else if (ch === 'email' && pref.channels?.email) {
      allowed.push('email');
    } else if (ch === 'push' && pref.channels?.push && pref.consent?.pushOptIn) {
      allowed.push('push');
    }
  }

  return allowed;
}

async function syncNotificationStatusFromLogs(notificationId) {
  if (!notificationId) return null;
  const allLogs = await NotificationLog.find({ notification: notificationId });
  if (!allLogs.length) return null;

  const channelsDelivered = allLogs.map((l) => ({
    channel: l.channel,
    status: l.status,
    providerMessageId: l.providerMessageId,
    sentAt: l.sentAt || l.createdAt,
    deliveredAt: l.deliveredAt,
    error: l.errorMessage || '',
  }));

  const statuses = allLogs.map((l) => l.status);
  let overall = 'sent';
  if (statuses.every((s) => s === 'delivered')) overall = 'delivered';
  else if (statuses.every((s) => s === 'failed')) overall = 'failed';
  else if (
    statuses.some((s) => s === 'failed') &&
    statuses.some((s) => s === 'sent' || s === 'delivered')
  ) {
    overall = 'partial';
  } else if (statuses.every((s) => s === 'skipped')) {
    overall = 'sent';
  }

  await Notification.updateOne(
    { _id: notificationId },
    { $set: { channelsDelivered, status: overall } }
  );

  return { overall, channelsDelivered };
}

async function upsertChannelLog({
  notificationId,
  userId,
  channel,
  eventType,
  recipient,
  status,
  providerMessageId = '',
  attempt = 1,
  errorCode = '',
  errorMessage = '',
  metadata = {},
  dedupKey = undefined,
}) {
  const provider = CHANNEL_TO_PROVIDER[channel] || 'socket_io';
  const idempotencyKey = notificationId ? `${notificationId}:${channel}` : undefined;

  const update = {
    notification: notificationId || null,
    user: userId,
    channel,
    provider,
    eventType,
    recipient: recipient || '',
    status,
    providerMessageId,
    attempt,
    errorCode,
    errorMessage,
    metadata,
    ...(dedupKey ? { dedupKey } : {}),
    ...(status === 'sent' ? { sentAt: new Date() } : {}),
    ...(status === 'delivered' ? { deliveredAt: new Date() } : {}),
    ...(status === 'failed' ? { failedAt: new Date() } : {}),
  };

  if (idempotencyKey) {
    return NotificationLog.findOneAndUpdate(
      { idempotencyKey },
      { $set: update, $setOnInsert: { idempotencyKey } },
      { upsert: true, new: true }
    );
  }

  return NotificationLog.create(update);
}

/**
 * Executes provider calls independently for each requested channel (in_app, email, push)
 * and records accurate NotificationLog + Notification statuses.
 * Never claims confirmed device delivery on provider acceptance alone.
 */
async function deliverNotificationChannels({
  notificationId,
  userId,
  channels = [],
  type,
  title,
  message,
  link = '/notifications',
  metadata = {},
  attempt = 1,
}) {
  const user = await User.findById(userId).select('name email timezone status');
  if (!user || user.status === 'suspended') return [];

  const pref = await ensurePreferences(userId, user.timezone);
  if (notificationId) {
    await Notification.updateOne({ _id: notificationId }, { $set: { status: 'processing' } });
  }

  const dedupKey = metadata?.dedupKey;
  let hasRetryableFailure = false;

  const results = (
    await Promise.all(
      channels.map(async (channel) => {
        // Prevent re-sending a channel that already succeeded on a previous attempt
        if (notificationId) {
          const existingSuccess = await NotificationLog.findOne({
            idempotencyKey: `${notificationId}:${channel}`,
            status: { $in: ['sent', 'delivered'] },
          });
          if (existingSuccess) {
            return existingSuccess;
          }
        }

        if (channel === 'in_app') {
          if (!metadata?.inAppEmitted) {
            const notifDoc = notificationId ? await Notification.findById(notificationId) : null;
            if (notifDoc) {
              emitToUser(userId, 'notification:new', notifDoc);
            }
          }
          return upsertChannelLog({
            notificationId,
            userId,
            channel: 'in_app',
            eventType: type,
            recipient: String(userId),
            status: 'sent',
            attempt,
            dedupKey,
          });
        }

        if (channel === 'email') {
          if (pref.channels?.email === false) {
            return upsertChannelLog({
              notificationId,
              userId,
              channel: 'email',
              eventType: type,
              recipient: user.email || '',
              status: 'skipped',
              attempt,
              errorMessage: 'Email channel disabled by user preference',
            });
          }
          const res = await sendEmail({
            to: user.email,
            subject: `[Elvory] ${title}`,
            html: wrapEmailLayout(
              title,
              `<p>${escapeHtml(message)}</p>
               ${
                 link
                   ? `<p style="margin-top:20px;"><a href="${env.clientUrl}${link}" style="background:#D97D48;color:#0E0E10;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">View in Elvory</a></p>`
                   : ''
               }`
            ),
          });
          if (res.status === 'failed') hasRetryableFailure = true;
          return upsertChannelLog({
            notificationId,
            userId,
            channel: 'email',
            eventType: type,
            recipient: user.email,
            status: res.status,
            providerMessageId: res.providerMessageId,
            attempt,
            errorMessage: res.reason || '',
            dedupKey,
          });
        }

        if (channel === 'push') {
          if (!pref.channels?.push || !pref.consent?.pushOptIn) {
            return upsertChannelLog({
              notificationId,
              userId,
              channel: 'push',
              eventType: type,
              recipient: '0 device(s)',
              status: 'skipped',
              attempt,
              errorMessage: 'Push notification permission not granted or disabled',
            });
          }
          const res = await sendFcmToUser({
            userId,
            title,
            body: message,
            link: link || '/notifications',
            data: { type, notificationId: notificationId ? String(notificationId) : '', ...metadata },
          });
          if (res.status === 'failed') hasRetryableFailure = true;
          return upsertChannelLog({
            notificationId,
            userId,
            channel: 'push',
            eventType: type,
            recipient: `${res.results?.length || 0} device(s)`,
            status: res.status,
            providerMessageId: res.providerMessageId || '',
            attempt,
            errorCode: res.errorCode || '',
            errorMessage: res.error || '',
            metadata: { deviceResults: res.results || [] },
            dedupKey,
          });
        }

        return null;
      })
    )
  ).filter(Boolean);

  if (notificationId) {
    await syncNotificationStatusFromLogs(notificationId);
  }

  if (hasRetryableFailure && metadata?.throwOnFailure) {
    throw new Error('One or more notification providers failed; queued for retry.');
  }

  return results;
}

/**
 * Creates a deduplicated Notification record and queues delivery via BullMQ + Redis.
 * Falls back to inline execution in test mode or when queue is disabled.
 */
async function dispatchNotification({
  userId,
  type,
  title,
  message,
  link = '',
  dedupKey = undefined,
  metadata = {},
  forcedChannels = null,
  syncReturnLogs = false,
}) {
  const user = await User.findById(userId).select('name email timezone status');
  if (!user || user.status === 'suspended') return null;

  const pref = await ensurePreferences(userId, user.timezone);
  const channelsRequested = resolveConsentedChannels(pref, user, type, forcedChannels);
  if (!channelsRequested.length) return null;

  if (dedupKey) {
    const existing = await Notification.findOne({ user: userId, dedupKey });
    if (existing) return existing;

    const alreadyLogged = await NotificationLog.findOne({ user: userId, dedupKey }).select('_id');
    if (alreadyLogged) return null;
  }

  let notification;
  try {
    notification = await Notification.create({
      user: userId,
      type,
      title,
      message,
      link,
      channelsRequested,
      channelsDelivered: channelsRequested.map((c) => ({ channel: c, status: 'pending' })),
      status: 'pending',
      dedupKey,
      metadata,
    });
  } catch (err) {
    if (err.code === 11000) {
      return Notification.findOne({ user: userId, dedupKey });
    }
    throw err;
  }

  const inAppEmitted = channelsRequested.includes('in_app');
  if (inAppEmitted) {
    emitToUser(userId, 'notification:new', notification);
  }

  const payload = {
    notificationId: String(notification._id),
    userId: String(userId),
    channels: channelsRequested,
    type,
    title,
    message,
    link,
    metadata: { ...metadata, inAppEmitted, ...(dedupKey ? { dedupKey } : {}) },
  };

  if (syncReturnLogs || env.isTest) {
    const logs = await deliverNotificationChannels(payload);
    const fresh = await Notification.findById(notification._id);
    return syncReturnLogs ? { notification: fresh, logs } : fresh;
  }

  try {
    const queueEnabled = env.runEmbeddedWorker || env.useExternalWorker;
    const workerAvailable = queueEnabled ? await hasActiveNotificationWorkers() : false;
    if (!workerAvailable) {
      await deliverNotificationChannels(payload);
      return notification;
    }

    const job = await enqueueNotificationDelivery(
      { ...payload, metadata: { ...payload.metadata, throwOnFailure: true } },
      dedupKey ? `notif:${userId}:${dedupKey}` : undefined
    );
    if (!job) {
      await deliverNotificationChannels(payload);
    }
  } catch (err) {
    console.warn('[NotificationService] Queue unavailable, delivering inline:', err.message);
    await deliverNotificationChannels(payload);
  }

  return notification;
}

module.exports = {
  ensurePreferences,
  resolveConsentedChannels,
  syncNotificationStatusFromLogs,
  deliverNotificationChannels,
  dispatchNotification,
  upsertChannelLog,
};
