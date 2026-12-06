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

module.exports = {
  removeTaskAttachmentsFromDisk,
  deleteTasksCascade,
  deleteGroupCascade,
  deleteUserCascade,
};
