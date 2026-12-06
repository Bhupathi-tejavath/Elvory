const User = require('../models/User');
const Task = require('../models/Task');
const TaskComment = require('../models/TaskComment');
const Group = require('../models/Group');
const Category = require('../models/Category');
const Notification = require('../models/Notification');
const NotificationLog = require('../models/NotificationLog');
const ActivityLog = require('../models/ActivityLog');
const Report = require('../models/Report');
const AppSetting = require('../models/AppSetting');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const env = require('../config/env');
const { escapeRegex, slugify } = require('../utils/sanitize');
const { logActivity } = require('../services/activityService');
const { dispatchNotification } = require('../services/notificationService');
const { sendEmail, wrapEmailLayout, escapeHtml } = require('../services/emailService');
const { upsertChannelLog } = require('../services/notificationService');
const { deleteUserCascade, deleteTasksCascade, deleteGroupCascade } = require('../services/cleanupService');

const getOverview = asyncHandler(async (_req, res) => {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeStatusUsers,
    suspendedUsers,
    recentlyActiveUsers,
    totalTasks,
    completedTasks,
    personalTasks,
    groupTasks,
    totalGroups,
    openReports,
    notificationStats,
    recentTrend,
  ] = await Promise.all([
    User.countDocuments({ role: 'user' }),
    User.countDocuments({ role: 'user', status: 'active' }),
    User.countDocuments({ role: 'user', status: 'suspended' }),
    User.countDocuments({ role: 'user', lastActiveAt: { $gte: sevenDaysAgo } }),
    Task.countDocuments(),
    Task.countDocuments({ status: 'completed' }),
    Task.countDocuments({ scope: 'personal' }),
    Task.countDocuments({ scope: 'group' }),
    Group.countDocuments(),
    Report.countDocuments({ status: 'open' }),
    Notification.aggregate([
      { $unwind: '$channelsDelivered' },
      {
        $group: {
          _id: { channel: '$channelsDelivered.channel', status: '$channelsDelivered.status' },
          count: { $sum: 1 },
        },
      },
    ]),
    Task.aggregate([
      { $match: { createdAt: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          created: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  res.json({
    success: true,
    stats: {
      totalUsers,
      activeUsers: recentlyActiveUsers,
      activeStatusUsers,
      inactiveUsers: Math.max(0, activeStatusUsers - recentlyActiveUsers),
      suspendedUsers,
      totalTasks,
      completedTasks,
      pendingTasks: totalTasks - completedTasks,
      personalTasks,
      groupTasks,
      totalGroups,
      openReports,
    },
    notificationStats,
    recentTrend,
  });
});

const listUsers = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search, status } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const filter = {};
  if (status && ['active', 'suspended'].includes(status)) {
    filter.status = status;
  }
  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ name: regex }, { username: regex }, { email: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('name username email role status suspendedReason isEmailVerified timezone dailyGoal lastActiveAt createdAt')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    User.countDocuments(filter),
  ]);

  res.json({
    success: true,
    users,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const { status, reason = '' } = req.body;
  if (!['active', 'suspended'].includes(status)) {
    throw new AppError('Status must be active or suspended.', 400);
  }

  const target = await User.findById(req.params.id);
  if (!target) throw new AppError('User not found.', 404);
  if (target.role === 'admin') {
    throw new AppError('Cannot suspend or modify the administrator account.', 403);
  }

  target.status = status;
  target.suspendedReason = status === 'suspended' ? reason : '';
  await target.save({ validateBeforeSave: false });

  await logActivity({
    user: req.user._id,
    action: status === 'suspended' ? 'user_suspended' : 'user_reactivated',
    description: `Admin ${status === 'suspended' ? 'suspended' : 'reactivated'} @${target.username}`,
  });

  res.json({ success: true, user: target.toSafeJSON() });
});

const deleteUser = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new AppError('User not found.', 404);
  if (target.role === 'admin') {
    throw new AppError('Cannot delete the administrator account.', 403);
  }

  await deleteUserCascade(target._id);

  await logActivity({
    user: req.user._id,
    action: 'user_deleted',
    description: `Admin permanently deleted @${target.username} and associated data`,
  });

  res.json({ success: true, message: 'User and all associated data deleted from database.' });
});

const getPlatformActivity = asyncHandler(async (req, res) => {
  const { page = 1, limit = 30 } = req.query;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));

  const [activities, total] = await Promise.all([
    ActivityLog.find()
      .populate('user', 'name username role')
      .populate('group', 'name')
      .sort({ occurredAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    ActivityLog.countDocuments(),
  ]);

  res.json({
    success: true,
    activities,
    pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) || 1 },
  });
});

const getNotificationDelivery = asyncHandler(async (_req, res) => {
  const [channelBreakdown, recentLogs] = await Promise.all([
    NotificationLog.aggregate([
      {
        $group: {
          _id: { channel: '$channel', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    NotificationLog.find()
      .select('channel provider eventType recipient status providerMessageId attempt errorMessage createdAt')
      .populate('user', 'name username')
      .sort({ createdAt: -1 })
      .limit(40),
  ]);

  res.json({ success: true, channelBreakdown, recentLogs });
});

const sendAdminTestNotification = asyncHandler(async (req, res) => {
  const {
    userId,
    targetEmail,
    channels = ['in_app', 'email'],
    title = 'Elvory Admin Test Notification',
    message = 'This is an administrator test dispatch verifying Elvory delivery channels.',
  } = req.body || {};

  const allowedChannels = ['in_app', 'email', 'push'];
  if (!Array.isArray(channels) || !channels.length || channels.some((c) => !allowedChannels.includes(c))) {
    throw new AppError('Select valid notification channels (in_app, email, push).', 400);
  }

  // Direct email test to a specified email address
  if (targetEmail && targetEmail.trim()) {
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      throw new AppError('Please provide a valid target email address.', 400);
    }

    const emailRes = await sendEmail({
      to: cleanEmail,
      subject: `[Elvory] ${title}`,
      html: wrapEmailLayout(
        title,
        `<p>${escapeHtml(message)}</p>
         <p style="margin-top:20px;"><a href="${env.clientUrl}/notifications" style="background:#D97D48;color:#0E0E10;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">Open Elvory</a></p>`
      ),
    });

    const log = await upsertChannelLog({
      userId: req.user._id,
      channel: 'email',
      eventType: 'test_notification',
      recipient: cleanEmail,
      status: emailRes.status,
      providerMessageId: emailRes.providerMessageId,
      errorMessage: emailRes.reason || '',
      metadata: { isTest: true, sentByAdmin: String(req.user._id), directEmail: true },
    });

    return res.json({
      success: true,
      notification: null,
      logs: [log],
    });
  }

  const targetId = userId || req.user._id;
  const targetUser = await User.findById(targetId).select('_id status');
  if (!targetUser) {
    throw new AppError('Target user not found.', 404);
  }
  if (targetUser.status === 'suspended') {
    throw new AppError('Cannot send test notifications to a suspended account.', 400);
  }

  const result = await dispatchNotification({
    userId: targetUser._id,
    type: 'test_notification',
    title,
    message,
    link: '/notifications',
    forcedChannels: channels,
    syncReturnLogs: true,
    metadata: { isTest: true, sentByAdmin: String(req.user._id) },
  });

  if (!result) {
    throw new AppError(
      'No eligible enabled channels were available for this recipient. Enable Email or Push notifications in Notification Settings first.',
      400
    );
  }

  return res.json({
    success: true,
    notification: result.notification,
    logs: result.logs,
  });
});

const listGlobalCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isGlobal: true }).sort({ name: 1 });
  res.json({ success: true, categories });
});

const createGlobalCategory = asyncHandler(async (req, res) => {
  const { name, color = '#B85526', icon = 'folder' } = req.body;
  const slug = slugify(name);
  if (!slug) throw new AppError('Invalid category name.', 400);

  const exists = await Category.findOne({ slug, isGlobal: true });
  if (exists) throw new AppError('Global category already exists.', 409);

  const category = await Category.create({
    name,
    slug,
    color,
    icon,
    isGlobal: true,
    user: null,
  });

  res.status(201).json({ success: true, category });
});

const updateGlobalCategory = asyncHandler(async (req, res) => {
  const category = await Category.findOne({ _id: req.params.id, isGlobal: true });
  if (!category) throw new AppError('Global category not found.', 404);

  if (req.body.name !== undefined) {
    category.name = req.body.name;
    category.slug = slugify(req.body.name);
  }
  if (req.body.color !== undefined) category.color = req.body.color;
  if (req.body.icon !== undefined) category.icon = req.body.icon;
  if (req.body.isActive !== undefined) category.isActive = req.body.isActive;

  await category.save();
  res.json({ success: true, category });
});

const deleteGlobalCategory = asyncHandler(async (req, res) => {
  const category = await Category.findOneAndDelete({ _id: req.params.id, isGlobal: true });
  if (!category) throw new AppError('Global category not found.', 404);
  await Task.updateMany({ category: category._id }, { $set: { category: null, categoryName: '' } });
  res.json({ success: true, message: 'Global category deleted.' });
});

const listReports = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = status ? { status } : {};
  const reports = await Report.find(filter)
    .populate('reporter', 'name username')
    .populate('reviewedBy', 'name username')
    .sort({ createdAt: -1 })
    .limit(100);
  res.json({ success: true, reports });
});

const reviewReport = asyncHandler(async (req, res) => {
  const { status, adminNote = '' } = req.body;
  if (!['reviewed', 'resolved', 'dismissed'].includes(status)) {
    throw new AppError('Invalid report status.', 400);
  }

  const report = await Report.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        status,
        adminNote,
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!report) throw new AppError('Report not found.', 404);
  res.json({ success: true, report });
});

const deleteReport = asyncHandler(async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) throw new AppError('Report not found.', 404);

  if (req.query.deleteTarget === 'true') {
    if (report.targetType === 'task') {
      const targetTask = await Task.findById(report.targetId).select('_id attachments');
      if (targetTask) await deleteTasksCascade([targetTask]);
    } else if (report.targetType === 'comment') {
      await TaskComment.deleteOne({ _id: report.targetId });
    } else if (report.targetType === 'group') {
      await deleteGroupCascade(report.targetId);
    } else if (report.targetType === 'user') {
      const targetUser = await User.findById(report.targetId).select('role');
      if (targetUser && targetUser.role !== 'admin') {
        await deleteUserCascade(report.targetId);
      }
    }
  }

  await Report.deleteOne({ _id: report._id });
  res.json({ success: true, message: 'Report removed from database.' });
});

const getSettings = asyncHandler(async (_req, res) => {
  let settings = await AppSetting.findOne({ key: 'global' });
  if (!settings) {
    settings = await AppSetting.create({ key: 'global' });
  }
  res.json({ success: true, settings });
});

const updateSettings = asyncHandler(async (req, res) => {
  const allowed = [
    'allowPublicRegistration',
    'requireEmailVerification',
    'maxAttachmentSizeMb',
    'maxGroupsPerUser',
    'maintenanceMode',
    'announcementBanner',
  ];
  const updates = { updatedBy: req.user._id };
  for (const k of allowed) {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  }

  const settings = await AppSetting.findOneAndUpdate(
    { key: 'global' },
    { $set: updates },
    { upsert: true, new: true, runValidators: true }
  );

  res.json({ success: true, settings });
});

module.exports = {
  getOverview,
  listUsers,
  updateUserStatus,
  deleteUser,
  getPlatformActivity,
  getNotificationDelivery,
  sendAdminTestNotification,
  listGlobalCategories,
  createGlobalCategory,
  updateGlobalCategory,
  deleteGlobalCategory,
  listReports,
  reviewReport,
  deleteReport,
  getSettings,
  updateSettings,
};
