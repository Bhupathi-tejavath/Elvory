const express = require('express');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const notificationController = require('../controllers/notificationController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const {
  updateNotificationPrefSchema,
  createReportSchema,
  registerDeviceSchema,
  unregisterByTokenSchema,
  testNotificationSchema,
} = require('../validators/groupAndNotificationValidators');

const router = express.Router();

const sensitiveNotifLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { success: false, message: 'Too many notification requests. Try again later.' },
});

router.use(authenticate);

router.get('/', notificationController.listNotifications);
router.get('/logs', notificationController.listNotificationLogs);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);
router.delete('/', notificationController.deleteAllNotifications);
router.delete('/:id', notificationController.deleteNotification);

router.get('/preferences', notificationController.getPreferences);
router.patch('/preferences', validate(updateNotificationPrefSchema), notificationController.updatePreferences);

// FCM device token registration & management (Android + Desktop Browser)
router.get('/devices', notificationController.listDeviceTokens);
router.post(
  '/devices',
  sensitiveNotifLimiter,
  validate(registerDeviceSchema),
  notificationController.registerDeviceToken
);
router.delete(
  '/devices/by-token',
  validate(unregisterByTokenSchema),
  notificationController.removeDeviceTokenByValue
);
router.delete('/devices/:id', notificationController.removeDeviceToken);

// Live multi-channel test notification (in_app, email, push) - Admin only
router.post(
  '/test',
  requireRole('admin'),
  sensitiveNotifLimiter,
  validate(testNotificationSchema),
  notificationController.sendTestNotification
);

router.post('/report', validate(createReportSchema), notificationController.createReport);

module.exports = router;
