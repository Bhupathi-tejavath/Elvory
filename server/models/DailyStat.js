const mongoose = require('mongoose');

/**
 * Compact per-user, per-day completion counters kept for 365-day streaks and heatmap stats
 * after completed Task documents are automatically pruned from the database.
 */
const dailyStatSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    completedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: false, versionKey: false }
);

dailyStatSchema.index({ user: 1, dateKey: 1 }, { unique: true });
dailyStatSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('DailyStat', dailyStatSchema);
