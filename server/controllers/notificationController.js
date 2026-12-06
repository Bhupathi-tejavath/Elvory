const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const NotificationLog = require('../models/NotificationLog');
const DeviceToken = require('../models/DeviceToken');
const Report = require('../models/Report');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  ensurePreferences,
  dispatchNotification,
} = require('../services/notificationService');
const { isSmtpConfigured } = require('../services/emailService');
const { isFirebaseConfigured, validateFcmToken } = require('../services/providers/firebaseProvider');

const listNotifications = asyncHandler(async (req, res) => {
  const { page = 1, limit = 25, unreadOnly } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

  const filter = { user: req.user._id };
  if (unreadOnly === 'true') filter.isRead = false;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ isRead: 1, createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);

  res.json({
    success: true,
    notifications,
    unreadCount,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
});

const listNotificationLogs = asyncHandler(async (req, res) => {
  const { channel, status, page = 1, limit = 30 } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));

  const filter = { user: req.user._id };
  if (channel) filter.channel = channel;
  if (status) filter.status = status;

  const [logs, total] = await Promise.all([
    NotificationLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    NotificationLog.countDocuments(filter),
  ]);

  res.json({
    success: true,
    logs,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
});

const markAsRead = asyncHandler(async (req, res) => {
  const now = new Date();
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { isRead: true, readAt: now, acknowledgedAt: now } },
    { new: true }
  );
  if (!notification) throw new AppError('Notification not found.', 404);
  res.json({ success: true, notification });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  const now = new Date();
  await Notification.updateMany(
    { user: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: now, acknowledgedAt: now } }
  );
  res.json({ success: true, message: 'All notifications marked as read.' });
});

const deleteNotification = asyncHandler(async (req, res) => {
  const deleted = await Notification.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });
  if (!deleted) throw new AppError('Notification not found.', 404);
  await NotificationLog.deleteMany({ notification: deleted._id, user: req.user._id });
  res.json({ success: true, message: 'Notification removed.' });
});

const deleteAllNotifications = asyncHandler(async (req, res) => {
  await Promise.all([
    Notification.deleteMany({ user: req.user._id }),
    NotificationLog.deleteMany({ user: req.user._id }),
  ]);
  res.json({ success: true, message: 'All notifications removed from database.' });
});

const getPreferences = asyncHandler(async (req, res) => {
  const [preferences, devices] = await Promise.all([
    ensurePreferences(req.user._id, req.user.timezone),
    DeviceToken.find({ user: req.user._id, isActive: true }).sort({ lastUsedAt: -1 }),
  ]);

  res.json({
    success: true,
    preferences,
    devices,
    providerStatus: {
      email: isSmtpConfigured(),
      push: isFirebaseConfigured(),
    },
  });
});

const updatePreferences = asyncHandler(async (req, res) => {
  const pref = await ensurePreferences(req.user._id, req.user.timezone);
  const { channels, events, consent, reminderTime, deadlineLeadMinutes, weeklySummaryDay, timezone } =
    req.body;

  if (channels) {
    pref.channels = { ...pref.channels.toObject(), ...channels };
  }
  if (events) {
    pref.events = { ...pref.events.toObject(), ...events };
  }
  if (consent) {
    const nextConsent = { ...pref.consent.toObject(), ...consent };
    if (consent.pushOptIn === true && !pref.consent?.pushOptInAt) {
      nextConsent.pushOptInAt = new Date();
    }
    pref.consent = nextConsent;
  }
  if (reminderTime !== undefined) pref.reminderTime = reminderTime;
  if (deadlineLeadMinutes !== undefined) pref.deadlineLeadMinutes = deadlineLeadMinutes;
  if (weeklySummaryDay !== undefined) pref.weeklySummaryDay = weeklySummaryDay;
  if (timezone !== undefined) pref.timezone = timezone;

  await pref.save();
  res.json({ success: true, preferences: pref });
});

/**
 * Registers an FCM device token for Android or Desktop Web Push.
 */
const registerDeviceToken = asyncHandler(async (req, res) => {
  const { token, platform, deviceName } = req.body;

  const check = await validateFcmToken(token);
  if (!check.valid) {
    throw new AppError(`Invalid FCM device token: ${check.reason}`, 400);
  }

  const device = await DeviceToken.findOneAndUpdate(
    { token },
    {
      $set: {
        user: req.user._id,
        platform,
        deviceName: deviceName || (platform === 'android' ? 'Android Device' : 'Desktop Browser'),
        userAgent: req.get('user-agent') || '',
        isActive: true,
        failureCount: 0,
        lastUsedAt: new Date(),
        invalidatedAt: null,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await NotificationPreference.updateOne(
    { user: req.user._id },
    {
      $set: {
        'channels.push': true,
        'consent.pushOptIn': true,
        'consent.pushOptInAt': new Date(),
      },
    }
  );

  res.status(201).json({ success: true, device });
});

const listDeviceTokens = asyncHandler(async (req, res) => {
  const devices = await DeviceToken.find({ user: req.user._id, isActive: true }).sort({
    lastUsedAt: -1,
  });
  res.json({ success: true, devices });
});

const removeDeviceToken = asyncHandler(async (req, res) => {
  const deleted = await DeviceToken.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });
  if (!deleted) throw new AppError('Device token not found.', 404);
  res.json({ success: true, message: 'Device token removed.' });
});

const removeDeviceTokenByValue = asyncHandler(async (req, res) => {
  const { token } = req.body;
  const deleted = await DeviceToken.findOneAndDelete({
    token: token.trim(),
    user: req.user._id,
  });
  if (!deleted) throw new AppError('Device token not found.', 404);
  res.json({ success: true, message: 'Device token removed.' });
});

/**
 * Triggers a live test notification across selected (in_app, email, push) channels
 * and returns provider acceptance / skip / failure statuses from NotificationLog.
 */
const sendTestNotification = asyncHandler(async (req, res) => {
  if (req.user?.role !== 'admin') {
    throw new AppError('Forbidden: only administrators can send test notifications or emails.', 403);
  }

  const {
    channels,
    title = 'Elvory Test Notification',
    message = 'This is a live test notification verifying your Elvory delivery channels.',
  } = req.body || {};

  const result = await dispatchNotification({
    userId: req.user._id,
    type: 'test_notification',
    title,
    message,
    link: '/notifications',
    forcedChannels: channels,
    syncReturnLogs: true,
    metadata: { isTest: true },
  });

  if (!result) {
    throw new AppError(
      'No eligible enabled channels were available for this test. Enable Email or Push notifications first.',
      400
    );
  }

  res.json({
    success: true,
    notification: result.notification,
    logs: result.logs,
  });
});

const createReport = asyncHandler(async (req, res) => {
  const report = await Report.create({
    reporter: req.user._id,
    targetType: req.body.targetType,
    targetId: req.body.targetId,
    reason: req.body.reason,
  });
  res.status(201).json({ success: true, message: 'Content reported for admin review.', report });
});

module.exports = {
  listNotifications,
  listNotificationLogs,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  deleteAllNotifications,
  getPreferences,
  updatePreferences,
  registerDeviceToken,
  listDeviceTokens,
  removeDeviceToken,
  removeDeviceTokenByValue,
  sendTestNotification,
  createReport,
};
