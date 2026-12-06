const mongoose = require('mongoose');

const notificationPreferenceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    channels: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      push: { type: Boolean, default: false },
    },
    events: {
      task_deadline_approaching: { type: Boolean, default: true },
      task_due_now: { type: Boolean, default: true },
      task_overdue: { type: Boolean, default: true },
      task_assigned: { type: Boolean, default: true },
      task_completed: { type: Boolean, default: true },
      group_invitation: { type: Boolean, default: true },
      task_comment: { type: Boolean, default: true },
      task_updated: { type: Boolean, default: true },
      daily_reminder: { type: Boolean, default: true },
      weekly_summary: { type: Boolean, default: true },
      test_notification: { type: Boolean, default: true },
    },
    consent: {
      pushOptIn: { type: Boolean, default: false },
      pushOptInAt: { type: Date, default: null },
    },
    reminderTime: {
      type: String,
      default: '09:00',
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Reminder time must be in HH:mm format'],
    },
    deadlineLeadMinutes: {
      type: Number,
      min: 5,
      max: 1440,
      default: 10,
    },
    weeklySummaryDay: {
      type: Number,
      min: 0,
      max: 6,
      default: 0, // Sunday
    },
    timezone: {
      type: String,
      default: 'UTC',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('NotificationPreference', notificationPreferenceSchema);
