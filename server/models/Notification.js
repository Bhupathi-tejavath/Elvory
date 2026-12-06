const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'task_deadline_approaching',
  'task_due_now',
  'task_overdue',
  'task_assigned',
  'task_completed',
  'group_invitation',
  'task_comment',
  'task_updated',
  'daily_reminder',
  'weekly_summary',
  'system_alert',
  'test_notification',
];

const deliveryLogSchema = new mongoose.Schema(
  {
    channel: {
      type: String,
      enum: ['in_app', 'email', 'push'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'sent', 'delivered', 'failed', 'skipped'],
      required: true,
    },
    providerMessageId: { type: String, default: '' },
    sentAt: { type: Date, default: Date.now },
    deliveredAt: { type: Date, default: null },
    error: { type: String, default: '' },
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    link: {
      type: String,
      default: '',
    },
    channelsRequested: {
      type: [String],
      default: ['in_app'],
    },
    channelsDelivered: {
      type: [deliveryLogSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'sent', 'delivered', 'partial', 'failed'],
      default: 'pending',
      index: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    acknowledgedAt: {
      type: Date,
      default: null,
    },
    dedupKey: {
      type: String,
      default: undefined,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
notificationSchema.index(
  { user: 1, dedupKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupKey: { $type: 'string' } },
  }
);
// Automatically remove seen notifications 10 minutes after readAt
notificationSchema.index({ readAt: 1 }, { expireAfterSeconds: 600 });
// Automatically remove unread/stale notifications after 7 days
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
