const mongoose = require('mongoose');

const LOG_STATUSES = ['pending', 'processing', 'sent', 'delivered', 'failed', 'skipped'];
const CHANNELS = ['in_app', 'email', 'push'];
const PROVIDERS = ['socket_io', 'nodemailer', 'fcm'];

const notificationLogSchema = new mongoose.Schema(
  {
    notification: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    channel: {
      type: String,
      enum: CHANNELS,
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: PROVIDERS,
      required: true,
    },
    eventType: {
      type: String,
      default: 'system_alert',
      index: true,
    },
    recipient: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: LOG_STATUSES,
      default: 'pending',
      index: true,
    },
    providerMessageId: {
      type: String,
      default: '',
      index: true,
    },
    attempt: {
      type: Number,
      default: 1,
    },
    idempotencyKey: {
      type: String,
      default: undefined,
    },
    dedupKey: {
      type: String,
      default: undefined,
    },
    errorCode: {
      type: String,
      default: '',
    },
    errorMessage: {
      type: String,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationLogSchema.index({ user: 1, createdAt: -1 });
notificationLogSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

notificationLogSchema.index(
  { user: 1, dedupKey: 1 },
  {
    partialFilterExpression: { dedupKey: { $type: 'string' } },
  }
);
// Automatically remove delivery logs after 24 hours
notificationLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('NotificationLog', notificationLogSchema);
module.exports.LOG_STATUSES = LOG_STATUSES;
module.exports.CHANNELS = CHANNELS;
module.exports.PROVIDERS = PROVIDERS;
