const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupInvitation = require('../models/GroupInvitation');
const Task = require('../models/Task');
const SubTask = require('../models/SubTask');
const TaskComment = require('../models/TaskComment');
const ActivityLog = require('../models/ActivityLog');
const User = require('../models/User');
const Report = require('../models/Report');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { slugify } = require('../utils/sanitize');
const { generateRandomToken, hashToken } = require('../utils/tokens');
const { logActivity } = require('../services/activityService');
const { dispatchNotification } = require('../services/notificationService');
const { sendGroupInvitationEmail } = require('../services/emailService');
const { deleteGroupCascade } = require('../services/cleanupService');
const { emitToGroup, emitToUser } = require('../sockets/socketManager');

const listMyGroups = asyncHandler(async (req, res) => {
  const memberships = await GroupMember.find({ user: req.user._id })
    .populate({
      path: 'group',
      populate: { path: 'owner', select: 'name username avatar' },
    })
    .sort({ joinedAt: -1 });

  const groupIds = memberships.filter((m) => m.group).map((m) => m.group._id);

  // Aggregate task stats per group
  const statsAgg = groupIds.length
    ? await Task.aggregate([
        { $match: { scope: 'group', group: { $in: groupIds } } },
        {
          $group: {
            _id: '$group',
            totalTasks: { $sum: 1 },
            completedTasks: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
            },
          },
        },
      ])
    : [];

  const statsMap = new Map(statsAgg.map((s) => [String(s._id), s]));

  const groups = memberships
    .filter((m) => m.group)
    .map((m) => {
      const st = statsMap.get(String(m.group._id)) || { totalTasks: 0, completedTasks: 0 };
      return {
        ...m.group.toObject(),
        myRole: m.role,
        joinedAt: m.joinedAt,
        taskStats: {
          totalTasks: st.totalTasks,
          completedTasks: st.completedTasks,
          completionRate: st.totalTasks ? Math.round((st.completedTasks / st.totalTasks) * 100) : 0,
        },
      };
    });

  res.json({ success: true, groups });
});

const createGroup = asyncHandler(async (req, res) => {
  const { name, description, avatarColor, visibility } = req.body;
  let baseSlug = slugify(name) || 'workspace';
  let slug = baseSlug;
  let suffix = 1;
  while (await Group.findOne({ slug }).select('_id')) {
    slug = `${baseSlug}-${suffix++}`;
  }

  const group = await Group.create({
    name,
    slug,
    description,
    avatarColor,
    visibility,
    owner: req.user._id,
    memberCount: 1,
  });

  await GroupMember.create({
    group: group._id,
    user: req.user._id,
    role: 'owner',
    invitedBy: req.user._id,
  });

  await logActivity({
    user: req.user._id,
    group: group._id,
    action: 'group_created',
    description: `${req.user.name} created group "${group.name}"`,
  });

  res.status(201).json({
    success: true,
    group: { ...group.toObject(), myRole: 'owner' },
  });
});

const getGroupDetail = asyncHandler(async (req, res) => {
  const groupId = req.params.id;
  const group = await Group.findById(groupId).populate('owner', 'name username avatar email');
  if (!group) throw new AppError('Group not found.', 404);

  const [members, tasks, invitations, activities] = await Promise.all([
    GroupMember.find({ group: groupId })
      .populate('user', 'name username email avatar status lastActiveAt')
      .sort({ role: 1, joinedAt: 1 }),
    Task.find({ scope: 'group', group: groupId })
      .populate('assignedTo', 'name username avatar')
      .populate('user', 'name username avatar')
      .populate('category', 'name color icon')
      .sort({ createdAt: -1 }),
    GroupInvitation.find({ group: groupId, status: 'pending' })
      .populate('invitedUser', 'name username email')
      .populate('invitedBy', 'name username')
      .sort({ createdAt: -1 }),
    ActivityLog.find({ group: groupId })
      .populate('user', 'name username avatar')
      .populate('task', 'title')
      .sort({ occurredAt: -1 })
      .limit(30),
  ]);

  // Attach subtasks to tasks
  const taskIds = tasks.map((t) => t._id);
  const allSubtasks = taskIds.length
    ? await SubTask.find({ task: { $in: taskIds } }).sort({ order: 1 }).lean()
    : [];
  const subtaskMap = new Map();
  for (const st of allSubtasks) {
    const k = String(st.task);
    if (!subtaskMap.has(k)) subtaskMap.set(k, []);
    subtaskMap.get(k).push(st);
  }
  const enrichedTasks = tasks.map((t) => ({
    ...t.toObject(),
    subtasks: subtaskMap.get(String(t._id)) || [],
  }));

  // Member contribution tracking
  const memberContributions = members.map((m) => {
    const uid = String(m.user?._id);
    const assignedTasks = enrichedTasks.filter((t) =>
      (t.assignedTo || []).some((a) => String(a._id || a) === uid)
    );
    const completedAssigned = assignedTasks.filter((t) => t.status === 'completed').length;
    const createdByMember = enrichedTasks.filter((t) => String(t.user?._id || t.user) === uid).length;
    return {
      user: m.user,
      role: m.role,
      joinedAt: m.joinedAt,
      assignedCount: assignedTasks.length,
      completedCount: completedAssigned,
      createdCount: createdByMember,
      completionRate: assignedTasks.length
        ? Math.round((completedAssigned / assignedTasks.length) * 100)
        : 0,
    };
  });

  const totalTasks = enrichedTasks.length;
  const completedTasks = enrichedTasks.filter((t) => t.status === 'completed').length;
  const inProgressTasks = enrichedTasks.filter((t) => t.status === 'in_progress').length;
  const todoTasks = enrichedTasks.filter((t) => t.status === 'todo').length;

  res.json({
    success: true,
    group: {
      ...group.toObject(),
      myRole: req.groupMembership.role,
    },
    members,
    memberContributions,
    tasks: enrichedTasks,
    invitations,
    activities,
    analytics: {
      totalTasks,
      completedTasks,
      inProgressTasks,
      todoTasks,
      completionRate: totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0,
    },
  });
});

const updateGroup = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.id);
  if (!group) throw new AppError('Group not found.', 404);

  const { name, description, avatarColor, visibility, settings } = req.body;
  if (name !== undefined) group.name = name;
  if (description !== undefined) group.description = description;
  if (avatarColor !== undefined) group.avatarColor = avatarColor;
  if (visibility !== undefined) group.visibility = visibility;
  if (settings) {
    group.settings = { ...group.settings.toObject(), ...settings };
  }
  await group.save();

  emitToGroup(group._id, 'group:updated', group);
  res.json({ success: true, group });
});

const deleteGroup = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.id);
  if (!group) throw new AppError('Group not found.', 404);

  await deleteGroupCascade(group._id);

  res.json({ success: true, message: 'Group workspace deleted.' });
});

const inviteMember = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.id);
  if (!group) throw new AppError('Group not found.', 404);

  const canInvite =
    req.groupMembership.role === 'owner' ||
    req.groupMembership.role === 'admin' ||
    group.settings?.allowMemberInvite;
  if (!canInvite) {
    throw new AppError('Forbidden: you do not have permission to invite members.', 403);
  }

  const { identifier, role } = req.body;
  const normalized = identifier.toLowerCase();

  const targetUser = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select('_id name username email status');

  const invitedEmail = targetUser ? targetUser.email : normalized;
  if (!invitedEmail.includes('@')) {
    throw new AppError('User not found with that username. Please provide a valid email or username.', 404);
  }

  if (targetUser) {
    const alreadyMember = await GroupMember.findOne({
      group: group._id,
      user: targetUser._id,
    });
    if (alreadyMember) {
      throw new AppError('This user is already a member of the group.', 409);
    }
  }

  const existingPending = await GroupInvitation.findOne({
    group: group._id,
    invitedEmail,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  });
  if (existingPending) {
    throw new AppError('A pending invitation already exists for this user.', 409);
  }

  const rawToken = generateRandomToken(20);
  const invitation = await GroupInvitation.create({
    group: group._id,
    invitedBy: req.user._id,
    invitedUser: targetUser ? targetUser._id : null,
    invitedEmail,
    role: req.groupMembership.role === 'member' ? 'member' : role || 'member',
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  await logActivity({
    user: req.user._id,
    group: group._id,
    action: 'member_invited',
    description: `${req.user.name} invited ${targetUser ? targetUser.name : invitedEmail} to "${group.name}"`,
  });

  if (targetUser) {
    await dispatchNotification({
      userId: targetUser._id,
      type: 'group_invitation',
      title: 'Group Workspace Invitation',
      message: `${req.user.name} invited you to join "${group.name}" as ${invitation.role}.`,
      link: '/groups',
      metadata: { groupId: group._id, invitationId: invitation._id },
    });
    emitToUser(targetUser._id, 'group:invitation', invitation);
  } else if (invitedEmail) {
    await sendGroupInvitationEmail({
      to: invitedEmail,
      inviterName: req.user.name,
      groupName: group.name,
      role: invitation.role,
    });
  }

  res.status(201).json({ success: true, invitation });
});

const listMyInvitations = asyncHandler(async (req, res) => {
  const invitations = await GroupInvitation.find({
    status: 'pending',
    expiresAt: { $gt: new Date() },
    $or: [{ invitedUser: req.user._id }, { invitedEmail: req.user.email }],
  })
    .populate('group', 'name slug description avatarColor memberCount')
    .populate('invitedBy', 'name username avatar')
    .sort({ createdAt: -1 });

  res.json({ success: true, invitations });
});

const respondToInvitation = asyncHandler(async (req, res) => {
  const { action } = req.body; // 'accept' | 'reject'
  if (!['accept', 'reject'].includes(action)) {
    throw new AppError('Action must be accept or reject.', 400);
  }

  const invitation = await GroupInvitation.findById(req.params.invitationId);
  if (!invitation) throw new AppError('Invitation not found.', 404);

  const isRecipient =
    String(invitation.invitedUser) === String(req.user._id) ||
    invitation.invitedEmail === req.user.email;
  if (!isRecipient) {
    throw new AppError('Forbidden: this invitation does not belong to you.', 403);
  }

  if (invitation.status !== 'pending') {
    throw new AppError(`Invitation has already been ${invitation.status}.`, 400);
  }

  if (invitation.expiresAt < new Date()) {
    invitation.status = 'expired';
    await invitation.save();
    throw new AppError('Invitation has expired.', 400);
  }

  if (action === 'reject') {
    invitation.status = 'rejected';
    invitation.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await invitation.save();
    return res.json({ success: true, message: 'Invitation declined.', invitation });
  }

  invitation.status = 'accepted';
  invitation.invitedUser = req.user._id;
  invitation.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await invitation.save();

  const existingMember = await GroupMember.findOne({
    group: invitation.group,
    user: req.user._id,
  });

  if (!existingMember) {
    await GroupMember.create({
      group: invitation.group,
      user: req.user._id,
      role: invitation.role,
      invitedBy: invitation.invitedBy,
    });
    const count = await GroupMember.countDocuments({ group: invitation.group });
    await Group.updateOne({ _id: invitation.group }, { $set: { memberCount: count } });
  }

  const group = await Group.findById(invitation.group);

  await logActivity({
    user: req.user._id,
    group: invitation.group,
    action: 'member_joined',
    description: `${req.user.name} joined "${group?.name || 'group'}"`,
  });

  emitToGroup(invitation.group, 'group:member_joined', {
    groupId: invitation.group,
    user: req.user.toSafeJSON(),
    role: invitation.role,
  });

  res.json({ success: true, message: 'Invitation accepted.', invitation, group });
});

const updateMemberRole = asyncHandler(async (req, res) => {
  const { id: groupId, userId } = req.params;
  const targetMember = await GroupMember.findOne({ group: groupId, user: userId });
  if (!targetMember) throw new AppError('Member not found.', 404);

  if (targetMember.role === 'owner') {
    throw new AppError('Cannot change the role of the group owner.', 400);
  }

  targetMember.role = req.body.role;
  await targetMember.save();

  await logActivity({
    user: req.user._id,
    group: groupId,
    action: 'member_role_updated',
    description: `${req.user.name} updated member role to ${req.body.role}`,
  });

  emitToGroup(groupId, 'group:member_updated', targetMember);
  res.json({ success: true, member: targetMember });
});

const removeMember = asyncHandler(async (req, res) => {
  const { id: groupId, userId } = req.params;
  const targetMember = await GroupMember.findOne({ group: groupId, user: userId }).populate(
    'user',
    'name'
  );
  if (!targetMember) throw new AppError('Member not found.', 404);

  if (targetMember.role === 'owner') {
    throw new AppError('Group owner cannot be removed. Delete the group instead.', 400);
  }

  const isSelf = String(userId) === String(req.user._id);
  const canManage =
    req.groupMembership.role === 'owner' ||
    (req.groupMembership.role === 'admin' && targetMember.role === 'member');

  if (!isSelf && !canManage) {
    throw new AppError('Forbidden: insufficient group permissions to remove this member.', 403);
  }

  await Promise.all([
    targetMember.deleteOne(),
    Task.updateMany({ group: groupId }, { $pull: { assignedTo: userId } }),
    GroupInvitation.deleteMany({ group: groupId, invitedUser: userId }),
  ]);
  const count = await GroupMember.countDocuments({ group: groupId });
  await Group.updateOne({ _id: groupId }, { $set: { memberCount: Math.max(1, count) } });

  await logActivity({
    user: req.user._id,
    group: groupId,
    action: 'member_removed',
    description: isSelf
      ? `${req.user.name} left the group`
      : `${req.user.name} removed ${targetMember.user?.name || 'a member'} from the group`,
  });

  emitToGroup(groupId, 'group:member_removed', { groupId, userId });
  res.json({ success: true, message: 'Member removed from group.' });
});

const addTaskComment = asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.taskId);
  if (!task) throw new AppError('Task not found.', 404);

  if (task.scope === 'personal') {
    if (String(task.user) !== String(req.user._id)) {
      throw new AppError('Forbidden.', 403);
    }
  } else {
    const member = await GroupMember.findOne({ group: task.group, user: req.user._id });
    if (!member) throw new AppError('Forbidden: not a group member.', 403);
  }

  const comment = await TaskComment.create({
    task: task._id,
    group: task.group,
    author: req.user._id,
    content: req.body.content,
  });

  await comment.populate('author', 'name username avatar');

  await logActivity({
    user: req.user._id,
    group: task.group,
    task: task._id,
    action: 'comment_added',
    description: `${req.user.name} commented on "${task.title}"`,
  });

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:comment_added', { taskId: task._id, comment });

    const recipients = new Set([
      String(task.user),
      ...(task.assignedTo || []).map((id) => String(id)),
    ]);
    recipients.delete(String(req.user._id));

    for (const recipientId of recipients) {
      await dispatchNotification({
        userId: recipientId,
        type: 'task_comment',
        title: `New Comment on "${task.title}"`,
        message: `${req.user.name}: ${req.body.content.slice(0, 120)}`,
        link: `/groups/${task.group}`,
        metadata: { taskId: task._id, groupId: task.group, commentId: comment._id },
      });
    }
  }

  res.status(201).json({ success: true, comment });
});

const deleteTaskComment = asyncHandler(async (req, res) => {
  const comment = await TaskComment.findById(req.params.commentId);
  if (!comment) throw new AppError('Comment not found.', 404);

  let canDelete = String(comment.author) === String(req.user._id);
  if (!canDelete && comment.group) {
    const member = await GroupMember.findOne({ group: comment.group, user: req.user._id });
    if (member && ['owner', 'admin'].includes(member.role)) canDelete = true;
  }
  if (!canDelete) throw new AppError('Forbidden: cannot delete this comment.', 403);

  await Promise.all([
    comment.deleteOne(),
    Report.deleteMany({ targetType: 'comment', targetId: comment._id }),
  ]);
  if (comment.group) {
    emitToGroup(comment.group, 'group:comment_deleted', {
      taskId: comment.task,
      commentId: comment._id,
    });
  }

  res.json({ success: true, message: 'Comment deleted.' });
});

module.exports = {
  listMyGroups,
  createGroup,
  getGroupDetail,
  updateGroup,
  deleteGroup,
  inviteMember,
  listMyInvitations,
  respondToInvitation,
  updateMemberRole,
  removeMember,
  addTaskComment,
  deleteTaskComment,
};
