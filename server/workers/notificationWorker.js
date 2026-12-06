const { Worker } = require('bullmq');
const { connectDB, disconnectDB } = require('../config/db');
const { createRedisConnection } = require('../config/redis');
const Task = require('../models/Task');
const User = require('../models/User');
const NotificationPreference = require('../models/NotificationPreference');
const { deliverNotificationChannels, dispatchNotification } = require('../services/notificationService');
const { pruneExpiredDatabaseRecords } = require('../services/cleanupService');
const { registerRepeatableSchedulers, closeNotificationQueue } = require('../queues/notificationQueue');
const { closeSocketRedis } = require('../sockets/socketManager');
const {
  formatDateKey,
  formatTimeKey,
  formatDateTimeInTz,
  isWithinReminderWindow,
  getDayOfWeekInTz,
} = require('../utils/dateUtils');

async function getUserSchedulePrefsMap(userIds) {
  const uniqueIds = [...new Set(userIds.map(String))];
  const [prefs, users] = await Promise.all([
    NotificationPreference.find({ user: { $in: uniqueIds } }).select(
      'user timezone deadlineLeadMinutes'
    ),
    User.find({ _id: { $in: uniqueIds } }).select('timezone'),
  ]);
  const userTzMap = new Map(users.map((u) => [String(u._id), u.timezone || 'UTC']));
  const prefMap = new Map();
  for (const p of prefs) {
    prefMap.set(String(p.user), {
      timezone: p.timezone || userTzMap.get(String(p.user)) || 'UTC',
      deadlineLeadMinutes: p.deadlineLeadMinutes || 10,
    });
  }
  for (const id of uniqueIds) {
    if (!prefMap.has(id)) {
      prefMap.set(id, {
        timezone: userTzMap.get(id) || 'UTC',
        deadlineLeadMinutes: 10,
      });
    }
  }
  return prefMap;
}

/**
 * Checks whether a task still exists and is pending before sending reminders.
 */
async function handleDelayedTaskReminder(data) {
  const { taskId, reminderKind } = data;
  const task = await Task.findById(taskId).select(
    'title status user assignedTo scope group deadline dueDate'
  );

  // Never send reminders for deleted or completed tasks
  if (!task || task.status === 'completed') {
    return { skipped: true, reason: !task ? 'Task deleted' : 'Task already completed' };
  }

  const dueDate = task.deadline || task.dueDate;
  if (!dueDate) return { skipped: true, reason: 'No deadline on task' };

  const dueMs = new Date(dueDate).getTime();
  const recipients =
    task.scope === 'group' && task.assignedTo?.length ? task.assignedTo : [task.user];
  const prefMap = await getUserSchedulePrefsMap(recipients);

  const isOverdue = reminderKind === 'overdue';
  const isAtTime = reminderKind === 'at_time';
  const now = new Date();

  for (const userId of recipients) {
    const userPref = prefMap.get(String(userId)) || { timezone: 'UTC', deadlineLeadMinutes: 10 };
    const tz = userPref.timezone || 'UTC';
    const userTodayKey = formatDateKey(now, tz);
    const formattedDue = formatDateTimeInTz(dueDate, tz);

    let type = 'task_deadline_approaching';
    let title = 'Upcoming Task Reminder';
    let message = `"${task.title}" is due in ${userPref.deadlineLeadMinutes || 10} minutes (${formattedDue}).`;
    let dedupKey = `approaching:${task._id}:${dueMs}`;

    if (isAtTime) {
      type = 'task_due_now';
      title = 'Task Due Now';
      message = `"${task.title}" is scheduled right now (${formattedDue}).`;
      dedupKey = `due_now:${task._id}:${dueMs}`;
    } else if (isOverdue) {
      type = 'task_overdue';
      title = 'Task Still Pending (Overdue)';
      message = `"${task.title}" is still pending after its scheduled time (${formattedDue}).`;
      dedupKey = `overdue:${task._id}:${userTodayKey}`;
    }

    await dispatchNotification({
      userId,
      type,
      title,
      message,
      link: task.scope === 'group' ? `/groups/${task.group}` : '/tasks',
      dedupKey,
      metadata: { taskId: String(task._id) },
    });
  }

  return { processed: true, recipients: recipients.length };
}

/**
 * Processes daily reminders and weekly productivity reports respecting user timezones.
 */
async function handleDailyWeeklyScan(now = new Date()) {
  const cursor = NotificationPreference.find({
    $or: [{ 'events.daily_reminder': true }, { 'events.weekly_summary': true }],
  }).cursor();

  let scanned = 0;
  let dispatched = 0;

  for await (const pref of cursor) {
    scanned += 1;
    const tz = pref.timezone || 'UTC';
    const currentHm = formatTimeKey(now, tz);
    const todayKey = formatDateKey(now, tz);

    if (!isWithinReminderWindow(currentHm, pref.reminderTime, 15)) continue;

    if (pref.events?.daily_reminder) {
      const pendingCount = await Task.countDocuments({
        status: { $ne: 'completed' },
        $or: [
          { user: pref.user, scope: 'personal' },
          { scope: 'group', assignedTo: pref.user },
        ],
      });
      if (pendingCount > 0) {
        await dispatchNotification({
          userId: pref.user,
          type: 'daily_reminder',
          title: 'Daily Productivity Reminder',
          message: `You have ${pendingCount} pending task(s) today (${todayKey}, ${tz}). Keep your streak going!`,
          link: '/dashboard',
          dedupKey: `daily:${todayKey}`,
        });
        dispatched += 1;
      }
    }

    if (pref.events?.weekly_summary && getDayOfWeekInTz(now, tz) === pref.weeklySummaryDay) {
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const [completedThisWeek, pendingCount] = await Promise.all([
        Task.countDocuments({
          status: 'completed',
          completedAt: { $gte: sevenDaysAgo },
          $or: [{ user: pref.user }, { scope: 'group', assignedTo: pref.user }],
        }),
        Task.countDocuments({
          status: { $ne: 'completed' },
          $or: [
            { user: pref.user, scope: 'personal' },
            { scope: 'group', assignedTo: pref.user },
          ],
        }),
      ]);
      await dispatchNotification({
        userId: pref.user,
        type: 'weekly_summary',
        title: 'Weekly Productivity Report',
        message: `Weekly summary (${tz}): ${completedThisWeek} task(s) completed in the past 7 days, ${pendingCount} currently pending.`,
        link: '/contributions',
        dedupKey: `weekly:${todayKey}`,
      });
      dispatched += 1;
    }
  }

  return { scanned, dispatched };
}

/**
 * Fallback sweep for overdue / approaching deadlines in case tasks were seeded or bulk-imported.
 * Uses the exact same dedupKey format as delayed jobs to prevent duplicate alerts.
 */
async function handleDeadlineFallbackScan(now = new Date()) {
  const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const [overdueTasks, upcomingTasks] = await Promise.all([
    Task.find({
      status: { $ne: 'completed' },
      $or: [{ deadline: { $lt: now } }, { deadline: null, dueDate: { $lt: now } }],
    })
      .select('title status user assignedTo scope group deadline dueDate')
      .limit(200),
    Task.find({
      status: { $ne: 'completed' },
      $or: [
        { deadline: { $gte: now, $lte: in24Hours } },
        { deadline: null, dueDate: { $gte: now, $lte: in24Hours } },
      ],
    })
      .select('title status user assignedTo scope group deadline dueDate')
      .limit(200),
  ]);

  const allUserIds = [];
  for (const t of [...overdueTasks, ...upcomingTasks]) {
    const recips = t.scope === 'group' && t.assignedTo?.length ? t.assignedTo : [t.user];
    allUserIds.push(...recips);
  }
  const prefMap = await getUserSchedulePrefsMap(allUserIds);

  for (const task of overdueTasks) {
    const dueDate = task.deadline || task.dueDate;
    const dueMs = new Date(dueDate).getTime();
    const msPastDue = now.getTime() - dueMs;
    const recipients =
      task.scope === 'group' && task.assignedTo?.length ? task.assignedTo : [task.user];

    for (const userId of recipients) {
      const tz = prefMap.get(String(userId))?.timezone || 'UTC';
      const userTodayKey = formatDateKey(now, tz);
      const formattedDue = formatDateTimeInTz(dueDate, tz);

      // Fire at-time notification if task just crossed its due time (within 5 minutes)
      if (msPastDue >= 0 && msPastDue <= 5 * 60 * 1000) {
        await dispatchNotification({
          userId,
          type: 'task_due_now',
          title: 'Task Due Now',
          message: `"${task.title}" is scheduled right now (${formattedDue}).`,
          link: task.scope === 'group' ? `/groups/${task.group}` : '/tasks',
          dedupKey: `due_now:${task._id}:${dueMs}`,
          metadata: { taskId: String(task._id) },
        });
      }

      // Fire overdue / after-pending notification once due time has passed by >= 5 min (or on catch-up)
      if (msPastDue >= 5 * 60 * 1000) {
        await dispatchNotification({
          userId,
          type: 'task_overdue',
          title: 'Task Still Pending (Overdue)',
          message: `"${task.title}" was due at ${formattedDue} and is still pending.`,
          link: task.scope === 'group' ? `/groups/${task.group}` : '/tasks',
          dedupKey: `overdue:${task._id}:${userTodayKey}`,
          metadata: { taskId: String(task._id) },
        });
      }
    }
  }

  let approachingDispatched = 0;
  for (const task of upcomingTasks) {
    const dueDate = task.deadline || task.dueDate;
    const dueMs = new Date(dueDate).getTime();
    const recipients =
      task.scope === 'group' && task.assignedTo?.length ? task.assignedTo : [task.user];

    for (const userId of recipients) {
      const pref = prefMap.get(String(userId)) || { timezone: 'UTC', deadlineLeadMinutes: 10 };
      const leadMinutes = Math.max(5, Number(pref.deadlineLeadMinutes) || 10);
      const leadMs = leadMinutes * 60 * 1000;
      const msRemaining = dueMs - now.getTime();
      if (msRemaining > leadMs) continue;

      const formattedDue = formatDateTimeInTz(dueDate, pref.timezone || 'UTC');
      await dispatchNotification({
        userId,
        type: 'task_deadline_approaching',
        title: 'Upcoming Task Reminder',
        message: `"${task.title}" is due in ${leadMinutes} minutes (${formattedDue}).`,
        link: task.scope === 'group' ? `/groups/${task.group}` : '/tasks',
        dedupKey: `approaching:${task._id}:${dueMs}`,
        metadata: { taskId: String(task._id) },
      });
      approachingDispatched += 1;
    }
  }

  return {
    overdueCount: overdueTasks.length,
    upcomingCount: upcomingTasks.length,
    approachingDispatched,
  };
}

function createNotificationWorker() {
  const connection = createRedisConnection('bullmq-worker');
  const worker = new Worker(
    'taskflow-notifications',
    async (job) => {
      switch (job.name) {
        case 'deliver-notification':
          return deliverNotificationChannels({
            ...job.data,
            attempt: job.attemptsMade + 1,
          });
        case 'delayed-task-reminder':
          return handleDelayedTaskReminder(job.data);
        case 'daily-weekly-scan':
          return handleDailyWeeklyScan();
        case 'deadline-fallback-scan':
          return handleDeadlineFallbackScan();
        case 'db-prune-scan':
          return pruneExpiredDatabaseRecords();
        default:
          return null;
      }
    },
    {
      connection,
      concurrency: 10,
    }
  );

  worker.on('completed', (job) => {
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Worker] Completed job ${job.name} (${job.id})`);
    }
  });

  worker.on('failed', (job, err) => {
    console.error(
      `[Worker] Job ${job?.name} (${job?.id}) failed on attempt ${job?.attemptsMade}: ${err.message}`
    );
  });

  return { worker, connection };
}

async function startStandaloneWorker() {
  await connectDB();
  await registerRepeatableSchedulers();
  const { worker, connection } = createNotificationWorker();
  console.log('[Elvory:Worker] Standalone notification worker running...');

  const shutdown = async (signal) => {
    console.log(`[Elvory:Worker] Received ${signal}, shutting down...`);
    await worker.close();
    await connection.quit().catch(() => {});
    await closeNotificationQueue();
    await closeSocketRedis();
    await disconnectDB();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  startStandaloneWorker().catch((err) => {
    console.error('[Elvory:Worker] Fatal startup error:', err.message);
    process.exit(1);
  });
}

module.exports = {
  createNotificationWorker,
  handleDelayedTaskReminder,
  handleDailyWeeklyScan,
  handleDeadlineFallbackScan,
};
