const mongoose = require('mongoose');

const deviceTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: [true, 'Device token is required'],
      unique: true,
      trim: true,
      minlength: [20, 'Invalid FCM device token'],
      maxlength: [4096, 'Device token exceeds max length'],
    },
    platform: {
      type: String,
      enum: ['web', 'android', 'ios'],
      required: true,
      default: 'web',
    },
    deviceName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'Browser',
    },
    userAgent: {
      type: String,
      maxlength: 500,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    failureCount: {
      type: Number,
      default: 0,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    invalidatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

deviceTokenSchema.index({ user: 1, isActive: 1 });
// Automatically remove invalidated device tokens 24 hours after invalidation
deviceTokenSchema.index({ invalidatedAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('DeviceToken', deviceTokenSchema);
