const Task = require('../models/Task');
const SubTask = require('../models/SubTask');
const Category = require('../models/Category');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const TaskComment = require('../models/TaskComment');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { escapeRegex } = require('../utils/sanitize');
const { formatDateKey, formatDateTimeInTz, safeTimezone } = require('../utils/dateUtils');
const { syncTaskSubtaskProgress, spawnNextRecurringTask } = require('../services/taskService');
const { logActivity } = require('../services/activityService');
const { dispatchNotification, ensurePreferences } = require('../services/notificationService');
const {
  scheduleTaskReminders,
  cancelTaskReminders,
  hasActiveNotificationWorkers,
} = require('../queues/notificationQueue');
const { deleteTasksCascade } = require('../services/cleanupService');
const { emitToGroup } = require('../sockets/socketManager');

async function syncTaskRemindersAndImmediateWindow(task, actingUser) {
  if (!task || task.status === 'completed') return;
  const targetDate = task.deadline || task.dueDate;
  if (!targetDate) return;

  const pref = await ensurePreferences(actingUser._id, actingUser.timezone);
  const leadMinutes = Math.max(5, Number(pref.deadlineLeadMinutes) || 10);
  await scheduleTaskReminders(task, leadMinutes).catch(() => {});

  const workerActive = await hasActiveNotificationWorkers().catch(() => false);
  if (workerActive) return;

  const dueMs = new Date(targetDate).getTime();
  const nowMs = Date.now();
  const leadMs = leadMinutes * 60 * 1000;
  const tz = pref.timezone || safeTimezone(actingUser.timezone);
  const formattedDue = formatDateTimeInTz(targetDate, tz);
  const recipients =
    task.scope === 'group' && task.assignedTo?.length
      ? task.assignedTo.map((a) => a._id || a)
      : [task.user._id || task.user];

  if (dueMs > nowMs && dueMs - nowMs <= leadMs) {
    for (const userId of recipients) {
      await dispatchNotification({
        userId,
        type: 'task_deadline_approaching',
        title: 'Upcoming Task Reminder',
        message: `"${task.title}" is due in ${leadMinutes} minutes (${formattedDue}).`,
        link: task.scope === 'group' ? `/groups/${task.group}` : '/tasks',
        dedupKey: `approaching:${task._id}:${dueMs}`,
        metadata: { taskId: String(task._id) },
      });
    }
  }
}

async function notifyTaskCompleted(freshTask, actingUser) {
  const link = freshTask.scope === 'group' ? `/groups/${freshTask.group}` : '/tasks';
  const actingId = String(actingUser._id);
  const creatorId = String(freshTask.user._id || freshTask.user);

  await dispatchNotification({
    userId: actingUser._id,
    type: 'task_completed',
    title: 'Task Completed',
    message: `Great work! You completed "${freshTask.title}".`,
    link,
    metadata: { taskId: String(freshTask._id), scope: freshTask.scope },
  });

  if (freshTask.scope === 'group' && freshTask.group && creatorId !== actingId) {
    await dispatchNotification({
      userId: creatorId,
      type: 'task_completed',
      title: 'Group Task Completed',
      message: `${actingUser.name} completed "${freshTask.title}".`,
      link,
      metadata: { taskId: String(freshTask._id), groupId: String(freshTask.group) },
    });
  }
}

async function verifyTaskAccess(taskId, userId, requireWriteDelete = false) {
  const task = await Task.findById(taskId);
  if (!task) throw new AppError('Task not found.', 404);

  if (task.scope === 'personal') {
    if (String(task.user) !== String(userId)) {
      throw new AppError('Forbidden: you do not have access to this personal task.', 403);
    }
    return { task, membership: null };
  }

  const membership = await GroupMember.findOne({ group: task.group, user: userId });
  if (!membership) {
    throw new AppError('Forbidden: you are not a member of this group.', 403);
  }
  if (requireWriteDelete && membership.role === 'member' && String(task.user) !== String(userId)) {
    const groupDoc = await Group.findById(task.group).select('settings.allowMemberTaskDelete');
    if (!groupDoc?.settings?.allowMemberTaskDelete) {
      throw new AppError('Forbidden: only group owners/admins or the task creator can delete this task.', 403);
    }
  }
  return { task, membership };
}

const listTasks = asyncHandler(async (req, res) => {
  const {
    scope = 'personal',
    group,
    status,
    priority,
    category,
    tag,
    view,
    search,
    startDate,
    endDate,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    page = 1,
    limit = 25,
  } = req.query;

  const filter = {};
  if (scope === 'group') {
    if (!group) throw new AppError('Group ID is required for group tasks.', 400);
    const membership = await GroupMember.findOne({ group, user: req.user._id });
    if (!membership) throw new AppError('Forbidden: not a member of this group.', 403);
    filter.scope = 'group';
    filter.group = group;
  } else {
    filter.scope = 'personal';
    filter.user = req.user._id;
  }

  if (status && ['todo', 'in_progress', 'completed'].includes(status)) {
    filter.status = status;
  }
  if (priority && ['low', 'medium', 'high', 'critical'].includes(priority)) {
    filter.priority = priority;
  }
  if (category) {
    filter.category = category;
  }
  if (tag) {
    filter.tags = tag;
  }

  const now = new Date();
  const tz = safeTimezone(req.user.timezone);
  const todayKey = formatDateKey(now, tz);

  if (view === 'today') {
    const dayStart = new Date(`${todayKey}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
    const padStart = new Date(dayStart.getTime() - 14 * 60 * 60 * 1000);
    const padEnd = new Date(dayEnd.getTime() + 14 * 60 * 60 * 1000);
    filter.$or = [
      { dueDate: { $gte: padStart, $lte: padEnd } },
      { deadline: { $gte: padStart, $lte: padEnd } },
      { startDate: { $gte: padStart, $lte: padEnd } },
      { dueDate: null, deadline: null, createdAt: { $gte: padStart, $lte: padEnd } },
    ];
    // Narrow in-memory by exact timezone dateKey below if needed; also keep non-completed or today's tasks
  } else if (view === 'pending') {
    filter.status = { $ne: 'completed' };
  } else if (view === 'completed') {
    filter.status = 'completed';
  } else if (view === 'overdue') {
    filter.status = { $ne: 'completed' };
    filter.$or = [{ deadline: { $lt: now } }, { deadline: null, dueDate: { $lt: now } }];
  } else if (view === 'upcoming') {
    filter.status = { $ne: 'completed' };
    filter.$or = [{ dueDate: { $gte: now } }, { deadline: { $gte: now } }];
  }

  if (startDate || endDate) {
    const dateCondition = {};
    if (startDate) dateCondition.$gte = new Date(startDate);
    if (endDate) dateCondition.$lte = new Date(endDate);
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [{ dueDate: dateCondition }, { deadline: dateCondition }, { startDate: dateCondition }],
    });
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [{ title: regex }, { description: regex }, { tags: regex }],
    });
  }

  const allowedSortFields = new Set(['createdAt', 'dueDate', 'deadline', 'priority', 'title', 'status', 'order']);
  const sortField = allowedSortFields.has(sortBy) ? sortBy : 'createdAt';
  const dir = sortOrder === 'asc' ? 1 : -1;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 25));
  const skip = (pageNum - 1) * limitNum;

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .populate('category', 'name color icon')
      .populate('assignedTo', 'name username avatar')
      .populate('user', 'name username avatar')
      .sort({ [sortField]: dir, createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Task.countDocuments(filter),
  ]);

  // Attach subtasks for returned tasks in one query
  const taskIds = tasks.map((t) => t._id);
  const subtasks = taskIds.length
    ? await SubTask.find({ task: { $in: taskIds } }).sort({ order: 1, createdAt: 1 }).lean()
    : [];
  const subtaskMap = new Map();
  for (const st of subtasks) {
    const k = String(st.task);
    if (!subtaskMap.has(k)) subtaskMap.set(k, []);
    subtaskMap.get(k).push(st);
  }

  let enriched = tasks.map((t) => ({
    ...t,
    subtasks: subtaskMap.get(String(t._id)) || [],
  }));

  if (view === 'today') {
    enriched = enriched.filter((t) => {
      const dueKey = t.dueDate ? formatDateKey(t.dueDate, tz) : null;
      const dlKey = t.deadline ? formatDateKey(t.deadline, tz) : null;
      return dueKey === todayKey || dlKey === todayKey;
    });
  }

  res.json({
    success: true,
    tasks: enriched,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
});

const getTask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  await task.populate([
    { path: 'category', select: 'name color icon' },
    { path: 'assignedTo', select: 'name username avatar email' },
    { path: 'user', select: 'name username avatar' },
    { path: 'group', select: 'name slug avatarColor' },
  ]);

  const [subtasks, comments] = await Promise.all([
    SubTask.find({ task: task._id }).sort({ order: 1, createdAt: 1 }),
    TaskComment.find({ task: task._id })
      .populate('author', 'name username avatar')
      .sort({ createdAt: 1 }),
  ]);

  res.json({
    success: true,
    task: {
      ...task.toObject(),
      subtasks,
      comments,
    },
  });
});

const createTask = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  const initialSubtasks = Array.isArray(payload.subtasks) ? payload.subtasks : [];
  delete payload.subtasks;

  if (payload.scope === 'group') {
    if (!payload.group) throw new AppError('Group ID is required for a group task.', 400);
    const membership = await GroupMember.findOne({ group: payload.group, user: req.user._id });
    if (!membership) throw new AppError('Forbidden: you are not a member of this group.', 403);
  } else {
    payload.scope = 'personal';
    payload.group = null;
    payload.assignedTo = [];
  }

  if (payload.category) {
    const cat = await Category.findById(payload.category);
    if (cat) payload.categoryName = cat.name;
  }

  const isCompleted = payload.status === 'completed';
  const task = await Task.create({
    ...payload,
    user: req.user._id,
    completedAt: isCompleted ? new Date() : null,
    completionPercentage: isCompleted ? 100 : 0,
  });

  if (initialSubtasks.length) {
    await SubTask.insertMany(
      initialSubtasks.map((st, idx) => ({
        task: task._id,
        title: st.title,
        isCompleted: Boolean(st.isCompleted),
        completedAt: st.isCompleted ? new Date() : null,
        order: idx,
        createdBy: req.user._id,
      }))
    );
    await syncTaskSubtaskProgress(task._id);
  }

  const freshTask = await Task.findById(task._id)
    .populate('category', 'name color icon')
    .populate('assignedTo', 'name username avatar')
    .populate('user', 'name username avatar');
  const subtasks = await SubTask.find({ task: task._id }).sort({ order: 1 });

  await logActivity({
    user: req.user._id,
    group: task.group,
    task: task._id,
    action: 'task_created',
    description: `${req.user.name} created task "${task.title}"`,
  });

  if (task.status !== 'completed' && (task.deadline || task.dueDate)) {
    await syncTaskRemindersAndImmediateWindow(task, req.user);
  }

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:task_created', { ...freshTask.toObject(), subtasks });
    for (const assigneeId of task.assignedTo || []) {
      if (String(assigneeId) !== String(req.user._id)) {
        await dispatchNotification({
          userId: assigneeId,
          type: 'task_assigned',
          title: 'New Task Assigned',
          message: `${req.user.name} assigned "${task.title}" to you.`,
          link: `/groups/${task.group}`,
          metadata: { taskId: task._id, groupId: task.group },
        });
      }
    }
  }

  res.status(201).json({
    success: true,
    task: { ...freshTask.toObject(), subtasks },
  });
});

const updateTask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  const prevStatus = task.status;
  const prevAssignees = new Set((task.assignedTo || []).map(String));

  const updates = { ...req.body };
  delete updates.user;
  delete updates.scope;
  delete updates.group;
  delete updates.subtasks;

  if (updates.category) {
    const cat = await Category.findById(updates.category);
    if (cat) updates.categoryName = cat.name;
  }

  if (updates.status === 'completed' && prevStatus !== 'completed') {
    updates.completedAt = new Date();
  } else if (updates.status && updates.status !== 'completed' && prevStatus === 'completed') {
    updates.completedAt = null;
  }

  Object.assign(task, updates);
  await task.save();
  const synced = await syncTaskSubtaskProgress(task._id);

  const freshTask = await Task.findById(task._id)
    .populate('category', 'name color icon')
    .populate('assignedTo', 'name username avatar')
    .populate('user', 'name username avatar');

  let spawnedNextTask = null;
  if (prevStatus !== 'completed' && freshTask.status === 'completed' && freshTask.isRecurring) {
    spawnedNextTask = await spawnNextRecurringTask(freshTask);
  }

  if (freshTask.status === 'completed') {
    await cancelTaskReminders(freshTask._id).catch(() => {});
  } else if (freshTask.deadline || freshTask.dueDate) {
    await syncTaskRemindersAndImmediateWindow(freshTask, req.user);
  }
  if (spawnedNextTask && (spawnedNextTask.deadline || spawnedNextTask.dueDate)) {
    await syncTaskRemindersAndImmediateWindow(spawnedNextTask, req.user);
  }

  await logActivity({
    user: req.user._id,
    group: freshTask.group,
    task: freshTask._id,
    action: freshTask.status === 'completed' && prevStatus !== 'completed' ? 'task_completed' : 'task_updated',
    description:
      freshTask.status === 'completed' && prevStatus !== 'completed'
        ? `${req.user.name} completed "${freshTask.title}"`
        : `${req.user.name} updated "${freshTask.title}"`,
  });

  if (prevStatus !== 'completed' && freshTask.status === 'completed') {
    await notifyTaskCompleted(freshTask, req.user);
  }

  if (freshTask.scope === 'group' && freshTask.group) {
    const payload = { ...freshTask.toObject(), subtasks: synced?.subtasks || [] };
    emitToGroup(freshTask.group, 'group:task_updated', payload);

    // Notify newly assigned users
    for (const assignee of freshTask.assignedTo || []) {
      const assigneeId = String(assignee._id || assignee);
      if (!prevAssignees.has(assigneeId) && assigneeId !== String(req.user._id)) {
        await dispatchNotification({
          userId: assigneeId,
          type: 'task_assigned',
          title: 'Task Assigned to You',
          message: `${req.user.name} assigned you to "${freshTask.title}".`,
          link: `/groups/${freshTask.group}`,
          metadata: { taskId: freshTask._id, groupId: freshTask.group },
        });
      }
    }
  }

  res.json({
    success: true,
    task: { ...freshTask.toObject(), subtasks: synced?.subtasks || [] },
    spawnedNextTask,
  });
});

const toggleTaskCompletion = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  const completing = task.status !== 'completed';

  task.status = completing ? 'completed' : 'todo';
  task.completedAt = completing ? new Date() : null;
  await task.save();

  const synced = await syncTaskSubtaskProgress(task._id);
  const freshTask = await Task.findById(task._id)
    .populate('category', 'name color icon')
    .populate('assignedTo', 'name username avatar')
    .populate('user', 'name username avatar');

  let spawnedNextTask = null;
  if (completing && freshTask.isRecurring) {
    spawnedNextTask = await spawnNextRecurringTask(freshTask);
  }

  if (completing) {
    await cancelTaskReminders(freshTask._id).catch(() => {});
  } else if (freshTask.deadline || freshTask.dueDate) {
    await syncTaskRemindersAndImmediateWindow(freshTask, req.user);
  }
  if (spawnedNextTask && (spawnedNextTask.deadline || spawnedNextTask.dueDate)) {
    await syncTaskRemindersAndImmediateWindow(spawnedNextTask, req.user);
  }

  await logActivity({
    user: req.user._id,
    group: freshTask.group,
    task: freshTask._id,
    action: completing ? 'task_completed' : 'task_reopened',
    description: completing
      ? `${req.user.name} completed "${freshTask.title}"`
      : `${req.user.name} reopened "${freshTask.title}"`,
  });

  if (completing) {
    await notifyTaskCompleted(freshTask, req.user);
  }

  if (freshTask.scope === 'group' && freshTask.group) {
    emitToGroup(freshTask.group, 'group:task_updated', {
      ...freshTask.toObject(),
      subtasks: synced?.subtasks || [],
    });
  }

  res.json({
    success: true,
    task: { ...freshTask.toObject(), subtasks: synced?.subtasks || [] },
    spawnedNextTask,
  });
});

const deleteTask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id, true);

  await deleteTasksCascade([task]);

  await logActivity({
    user: req.user._id,
    group: task.group,
    action: 'task_deleted',
    description: `${req.user.name} deleted task "${task.title}"`,
  });

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:task_deleted', { taskId: task._id, groupId: task.group });
  }

  res.json({ success: true, message: 'Task deleted successfully.' });
});

const addSubtask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  const count = await SubTask.countDocuments({ task: task._id });

  const subtask = await SubTask.create({
    task: task._id,
    title: req.body.title,
    isCompleted: Boolean(req.body.isCompleted),
    completedAt: req.body.isCompleted ? new Date() : null,
    order: count,
    createdBy: req.user._id,
  });

  const synced = await syncTaskSubtaskProgress(task._id);

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:task_updated', {
      ...synced.task.toObject(),
      subtasks: synced.subtasks,
    });
  }

  res.status(201).json({
    success: true,
    subtask,
    task: synced.task,
    subtasks: synced.subtasks,
  });
});

const updateSubtask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  const subtask = await SubTask.findOne({ _id: req.params.subtaskId, task: task._id });
  if (!subtask) throw new AppError('Subtask not found.', 404);

  if (req.body.title !== undefined) subtask.title = req.body.title;
  if (req.body.order !== undefined) subtask.order = req.body.order;
  if (req.body.isCompleted !== undefined) {
    subtask.isCompleted = req.body.isCompleted;
    subtask.completedAt = req.body.isCompleted ? new Date() : null;
  }

  await subtask.save();
  const synced = await syncTaskSubtaskProgress(task._id);

  await logActivity({
    user: req.user._id,
    group: task.group,
    task: task._id,
    action: subtask.isCompleted ? 'subtask_completed' : 'subtask_updated',
    description: `${req.user.name} ${subtask.isCompleted ? 'completed' : 'updated'} subtask "${subtask.title}"`,
  });

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:task_updated', {
      ...synced.task.toObject(),
      subtasks: synced.subtasks,
    });
  }

  res.json({
    success: true,
    subtask,
    task: synced.task,
    subtasks: synced.subtasks,
  });
});

const deleteSubtask = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  const subtask = await SubTask.findOneAndDelete({ _id: req.params.subtaskId, task: task._id });
  if (!subtask) throw new AppError('Subtask not found.', 404);

  const synced = await syncTaskSubtaskProgress(task._id);

  res.json({
    success: true,
    message: 'Subtask removed.',
    task: synced.task,
    subtasks: synced.subtasks,
  });
});

const uploadTaskAttachment = asyncHandler(async (req, res) => {
  const { task } = await verifyTaskAccess(req.params.id, req.user._id);
  if (!req.files || !req.files.length) {
    throw new AppError('Please select at least one file to upload.', 400);
  }

  const newAttachments = req.files.map((file) => ({
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    url: `/uploads/${file.filename}`,
    uploadedBy: req.user._id,
    uploadedAt: new Date(),
  }));

  task.attachments.push(...newAttachments);
  await task.save();

  await logActivity({
    user: req.user._id,
    group: task.group,
    task: task._id,
    action: 'attachment_uploaded',
    description: `${req.user.name} attached ${newAttachments.length} file(s) to "${task.title}"`,
  });

  if (task.scope === 'group' && task.group) {
    emitToGroup(task.group, 'group:task_updated', task);
  }

  res.status(201).json({
    success: true,
    attachments: task.attachments,
  });
});

module.exports = {
  listTasks,
  getTask,
  createTask,
  updateTask,
  toggleTaskCompletion,
  deleteTask,
  addSubtask,
  updateSubtask,
  deleteSubtask,
  uploadTaskAttachment,
};
