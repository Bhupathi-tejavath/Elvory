const ActivityLog = require('../models/ActivityLog');

/**
 * Records an activity entry without breaking caller flows on non-critical errors.
 */
async function logActivity({ user, group = null, task = null, action, description, metadata = {}, occurredAt = new Date() }) {
  try {
    return await ActivityLog.create({
      user,
      group,
      task,
      action,
      description,
      metadata,
      occurredAt,
    });
  } catch (err) {
    console.error('[ActivityService] Failed to log activity:', err.message);
    return null;
  }
}

module.exports = { logActivity };
