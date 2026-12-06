const fs = require('fs/promises');
const path = require('path');
const env = require('../config/env');
const User = require('../models/User');
const Task = require('../models/Task');
const SubTask = require('../models/SubTask');
const TaskComment = require('../models/TaskComment');
const Category = require('../models/Category');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupInvitation = require('../models/GroupInvitation');
const Notification = require('../models/Notification');
const NotificationLog = require('../models/NotificationLog');
const NotificationPreference = require('../models/NotificationPreference');
const DeviceToken = require('../models/DeviceToken');
const RefreshToken = require('../models/RefreshToken');
const ActivityLog = require('../models/ActivityLog');
const Report = require('../models/Report');
const DailyStat = require('../models/DailyStat');
const { formatDateKey, safeTimezone } = require('../utils/dateUtils');
const { cancelTaskReminders } = require('../queues/notificationQueue');

async function removeTaskAttachmentsFromDisk(tasks = []) {
  const uploadRoot = path.resolve(env.upload.dir);
  for (const t of tasks) {
    for (const att of t.attachments || []) {
      if (!att?.filename) continue;
      const filePath = path.resolve(uploadRoot, path.basename(att.filename));
      if (filePath.startsWith(uploadRoot)) {
        await fs.unlink(filePath).catch(() => {});
      }
    }
  }
}

async function deleteTasksCascade(taskDocs = []) {
  if (!taskDocs.length) return;
  const taskIds = taskDocs.map((t) => t._id);
  await removeTaskAttachmentsFromDisk(taskDocs);

  await Promise.all([
    SubTask.deleteMany({ task: { $in: taskIds } }),
    TaskComment.deleteMany({ task: { $in: taskIds } }),
    Report.deleteMany({ targetType: 'task', targetId: { $in: taskIds } }),
    Task.deleteMany({ _id: { $in: taskIds } }),
    ...taskIds.map((id) => cancelTaskReminders(id).catch(() => {})),
  ]);
}

async function deleteGroupCascade(groupId) {
  const groupTasks = await Task.find({ scope: 'group', group: groupId }).select('_id attachments');
  await deleteTasksCascade(groupTasks);

  await Promise.all([
    GroupMember.deleteMany({ group: groupId }),
    GroupInvitation.deleteMany({ group: groupId }),
    ActivityLog.deleteMany({ group: groupId }),
    Report.deleteMany({ targetType: 'group', targetId: groupId }),
    Group.deleteOne({ _id: groupId }),
  ]);
}

/**
 * Permanently removes a user and all associated records from MongoDB.
 */
async function deleteUserCascade(userId) {
  const userDoc = await User.findById(userId).select('_id email');
  if (!userDoc) return false;

  // 1. Delete groups owned by this user and all their tasks/members
  const ownedGroups = await Group.find({ owner: userId }).select('_id');
  for (const g of ownedGroups) {
    await deleteGroupCascade(g._id);
  }

  // 2. Delete all personal tasks created by this user
  const personalTasks = await Task.find({ user: userId, scope: 'personal' }).select('_id attachments');
  await deleteTasksCascade(personalTasks);

  // 3. Remove user from remaining shared groups & unassign from group tasks
  const remainingMemberships = await GroupMember.find({ user: userId }).select('group');
  const affectedGroupIds = remainingMemberships.map((m) => m.group);

  await Promise.all([
    GroupMember.deleteMany({ user: userId }),
    Task.updateMany({ assignedTo: userId }, { $pull: { assignedTo: userId } }),
    TaskComment.deleteMany({ author: userId }),
    GroupInvitation.deleteMany({
      $or: [{ invitedUser: userId }, { invitedBy: userId }, { invitedEmail: userDoc.email }],
    }),
    Category.deleteMany({ user: userId, isGlobal: false }),
    Notification.deleteMany({ user: userId }),
    NotificationLog.deleteMany({ user: userId }),
    NotificationPreference.deleteMany({ user: userId }),
    DeviceToken.deleteMany({ user: userId }),
    RefreshToken.deleteMany({ user: userId }),
    ActivityLog.deleteMany({ user: userId }),
    DailyStat.deleteMany({ user: userId }),
    Report.deleteMany({ $or: [{ reporter: userId }, { targetType: 'user', targetId: userId }] }),
  ]);

  // Update member counts on groups the user belonged to
  for (const gid of affectedGroupIds) {
    const count = await GroupMember.countDocuments({ group: gid });
    await Group.updateOne({ _id: gid }, { $set: { memberCount: Math.max(1, count) } });
  }

  await User.deleteOne({ _id: userId });
  return true;
}

const DEFAULT_COMPLETED_TASK_RETENTION_MS = 12 * 60 * 60 * 1000;
const DEFAULT_ACTIVITY_RETENTION_MS = 12 * 60 * 60 * 1000;
const DEFAULT_SEEN_NOTIF_RETENTION_MS = 10 * 60 * 1000;
const DEFAULT_UNREAD_NOTIF_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LOG_AND_TOKEN_RETENTION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_STAT_RETENTION_DAYS = 400;

function computeStatExpiry(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + DEFAULT_DAILY_STAT_RETENTION_DAYS);
  return dt;
}

/**
 * Archives daily completion counts into DailyStat (just per-day counts for streaks/heatmap)
 * and permanently removes completed tasks older than the retention window (12h by default).
 */
async function archiveAndPruneCompletedTasks(
  now = new Date(),
  retentionMs = DEFAULT_COMPLETED_TASK_RETENTION_MS
) {
  const cutoff = new Date(now.getTime() - retentionMs);
  let archivedTasks = 0;

  for (let batchIdx = 0; batchIdx < 5; batchIdx += 1) {
    const expiredTasks = await Task.find({
      status: 'completed',
      completedAt: { $ne: null, $lte: cutoff },
    })
      .select('user scope assignedTo completedAt dueDate deadline createdAt attachments')
      .limit(200);

    if (!expiredTasks.length) break;

    const userIdSet = new Set();
    for (const task of expiredTasks) {
      const recipients =
        task.scope === 'group' && task.assignedTo?.length ? task.assignedTo : [task.user];
      for (const uid of recipients) {
        if (uid) userIdSet.add(String(uid));
      }
    }

    const users = await User.find({ _id: { $in: [...userIdSet] } }).select('timezone');
    const tzMap = new Map(users.map((u) => [String(u._id), safeTimezone(u.timezone)]));

    // Aggregate per (userId, dateKey) increments before bulkWrite
    const aggMap = new Map();
    const bump = (uidStr, dateKey, incCompleted, incTotal) => {
      if (!dateKey) return;
      const mapKey = `${uidStr}:${dateKey}`;
      const entry = aggMap.get(mapKey) || {
        user: uidStr,
        dateKey,
        completedCount: 0,
        totalCount: 0,
      };
      entry.completedCount += incCompleted;
      entry.totalCount += incTotal;
      aggMap.set(mapKey, entry);
    };

    for (const task of expiredTasks) {
      const recipients =
        task.scope === 'group' && task.assignedTo?.length ? task.assignedTo : [task.user];
      const uniqueRecipients = [...new Set(recipients.filter(Boolean).map(String))];

      for (const uidStr of uniqueRecipients) {
        const tz = tzMap.get(uidStr) || 'UTC';
        const compKey = task.completedAt ? formatDateKey(task.completedAt, tz) : null;
        const targetDate = task.dueDate || task.deadline || task.createdAt;
        const schedKey = targetDate ? formatDateKey(targetDate, tz) : null;

        if (compKey) {
          bump(uidStr, compKey, 1, 1);
        }
        if (schedKey && schedKey !== compKey) {
          bump(uidStr, schedKey, 0, 1);
        }
      }
    }

    if (aggMap.size > 0) {
      const bulkOps = [...aggMap.values()].map((item) => ({
        updateOne: {
          filter: { user: item.user, dateKey: item.dateKey },
          update: {
            $inc: {
              completedCount: item.completedCount,
              totalCount: item.totalCount,
            },
            $setOnInsert: {
              expiresAt: computeStatExpiry(item.dateKey),
            },
          },
          upsert: true,
        },
      }));
      await DailyStat.bulkWrite(bulkOps, { ordered: false });
    }

    await deleteTasksCascade(expiredTasks);
    archivedTasks += expiredTasks.length;

    if (expiredTasks.length < 200) break;
  }

  return archivedTasks;
}

/**
 * Purges expired/seen notifications, old activity logs, completed tasks (after archiving daily counts),
 * stale delivery logs, revoked refresh tokens, resolved invitations, and invalidated device tokens.
 */
async function pruneExpiredDatabaseRecords(now = new Date()) {
  const nowMs = now.getTime();
  const seenNotifCutoff = new Date(nowMs - DEFAULT_SEEN_NOTIF_RETENTION_MS);
  const unreadNotifCutoff = new Date(nowMs - DEFAULT_UNREAD_NOTIF_RETENTION_MS);
  const activityCutoff = new Date(nowMs - DEFAULT_ACTIVITY_RETENTION_MS);
  const dayCutoff = new Date(nowMs - DEFAULT_LOG_AND_TOKEN_RETENTION_MS);
  const reportCutoff = new Date(nowMs - DEFAULT_UNREAD_NOTIF_RETENTION_MS);

  const archivedTasks = await archiveAndPruneCompletedTasks(now);

  const [
    seenNotifications,
    staleNotifications,
    logs,
    activities,
    tokens,
    invitations,
    devices,
    reports,
  ] = await Promise.all([
    Notification.deleteMany({ isRead: true, readAt: { $ne: null, $lte: seenNotifCutoff } }),
    Notification.deleteMany({ createdAt: { $lte: unreadNotifCutoff } }),
    NotificationLog.deleteMany({ createdAt: { $lte: dayCutoff } }),
    ActivityLog.deleteMany({ occurredAt: { $lte: activityCutoff } }),
    RefreshToken.deleteMany({
      $or: [
        { expiresAt: { $lte: now } },
        { revokedAt: { $ne: null, $lte: dayCutoff } },
      ],
    }),
    GroupInvitation.deleteMany({
      $or: [
        { expiresAt: { $lte: now } },
        { status: { $in: ['accepted', 'rejected', 'expired'] }, updatedAt: { $lte: dayCutoff } },
      ],
    }),
    DeviceToken.deleteMany({ isActive: false, invalidatedAt: { $ne: null, $lte: dayCutoff } }),
    Report.deleteMany({
      status: { $in: ['reviewed', 'resolved', 'dismissed'] },
      reviewedAt: { $ne: null, $lte: reportCutoff },
    }),
  ]);

  return {
    archivedTasks,
    deletedNotifications: (seenNotifications.deletedCount || 0) + (staleNotifications.deletedCount || 0),
    deletedLogs: logs.deletedCount || 0,
    deletedActivities: activities.deletedCount || 0,
    deletedTokens: tokens.deletedCount || 0,
    deletedInvitations: invitations.deletedCount || 0,
    deletedDevices: devices.deletedCount || 0,
    deletedReports: reports.deletedCount || 0,
  };
}

module.exports = {
  removeTaskAttachmentsFromDisk,
  deleteTasksCascade,
  deleteGroupCascade,
  deleteUserCascade,
  archiveAndPruneCompletedTasks,
  pruneExpiredDatabaseRecords,
};
