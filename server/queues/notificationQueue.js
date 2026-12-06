const { Queue } = require('bullmq');
const env = require('../config/env');
const { createRedisConnection } = require('../config/redis');

let queueConnection = null;
let notificationQueue = null;

function getNotificationQueue() {
  if (env.isTest) return null;
  if (notificationQueue) return notificationQueue;

  queueConnection = createRedisConnection('bullmq-producer');
  notificationQueue = new Queue('taskflow-notifications', {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 4,
      backoff: {
        type: 'exponential',
        delay: 5000,
      },
      removeOnComplete: { count: 500, age: 86400 },
      removeOnFail: { count: 500, age: 7 * 86400 },
    },
  });

  return notificationQueue;
}

async function enqueueNotificationDelivery(payload, jobId = undefined) {
  const queue = getNotificationQueue();
  if (!queue) return null;

  return queue.add('deliver-notification', payload, {
    ...(jobId ? { jobId } : {}),
  });
}

async function hasActiveNotificationWorkers() {
  const queue = getNotificationQueue();
  if (!queue) return false;
  try {
    const workers = await Promise.race([
      queue.getWorkers(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1000)),
    ]);
    return Array.isArray(workers) && workers.length > 0;
  } catch {
    return false;
  }
}

/**
 * Schedules delayed BullMQ reminder jobs for a task's deadline/dueDate:
 *  - leadMinutes before (default 10 min)
 *  - at exact scheduled time
 *  - after scheduled time if still pending
 * Automatically cancels stale jobs if dates changed or task is completed/deleted.
 */
async function scheduleTaskReminders(task, leadMinutes = 10) {
  const queue = getNotificationQueue();
  if (!queue || !task?._id) return;

  const taskId = String(task._id);
  const approachingJobId = `task-approaching-${taskId}`;
  const atTimeJobId = `task-due-${taskId}`;
  const overdueJobId = `task-overdue-${taskId}`;

  // Remove any previously queued delayed jobs for this task
  for (const jid of [approachingJobId, atTimeJobId, overdueJobId]) {
    try {
      const existing = await queue.getJob(jid);
      if (existing) await existing.remove();
    } catch {
      // Job may already be active/completed
    }
  }

  if (task.status === 'completed') return;

  const targetDate = task.deadline || task.dueDate;
  if (!targetDate) return;

  const dueMs = new Date(targetDate).getTime();
  const nowMs = Date.now();
  const safeLead = Math.max(5, Number(leadMinutes) || 10);
  const leadMs = safeLead * 60 * 1000;

  // 1. Before task (10 minutes before by default)
  const approachingDelay = dueMs - leadMs - nowMs;
  if (dueMs > nowMs) {
    await queue.add(
      'delayed-task-reminder',
      { taskId, reminderKind: 'approaching', scheduledFor: dueMs, leadMinutes: safeLead },
      { jobId: approachingJobId, delay: Math.max(0, approachingDelay) }
    );
  }

  // 2. At exact time of task
  const atTimeDelay = dueMs - nowMs;
  if (atTimeDelay > -60 * 1000) {
    await queue.add(
      'delayed-task-reminder',
      { taskId, reminderKind: 'at_time', scheduledFor: dueMs },
      { jobId: atTimeJobId, delay: Math.max(0, atTimeDelay) }
    );
  }

  // 3. After scheduled time if still pending (10 minutes after due time)
  const overdueDelay = dueMs + 10 * 60 * 1000 - nowMs;
  if (overdueDelay > 0) {
    await queue.add(
      'delayed-task-reminder',
      { taskId, reminderKind: 'overdue', scheduledFor: dueMs },
      { jobId: overdueJobId, delay: overdueDelay }
    );
  }
}

async function cancelTaskReminders(taskId) {
  const queue = getNotificationQueue();
  if (!queue || !taskId) return;

  for (const jid of [`task-approaching-${taskId}`, `task-due-${taskId}`, `task-overdue-${taskId}`]) {
    try {
      const job = await queue.getJob(jid);
      if (job) await job.remove();
    } catch {
      // ignore
    }
  }
}

/**
 * Registers repeatable BullMQ scheduler jobs for daily reminders, weekly summaries,
 * and fallback deadline/overdue sweeps.
 */
async function registerRepeatableSchedulers() {
  const queue = getNotificationQueue();
  if (!queue) return;

  await queue.upsertJobScheduler(
    'scheduler:daily-weekly-scan',
    { every: 60000 },
    { name: 'daily-weekly-scan', data: {} }
  );

  await queue.upsertJobScheduler(
    'scheduler:deadline-fallback-scan',
    { every: 60000 },
    { name: 'deadline-fallback-scan', data: {} }
  );

  await queue.upsertJobScheduler(
    'scheduler:db-prune-scan',
    { every: 5 * 60 * 1000 },
    { name: 'db-prune-scan', data: {} }
  );
}

async function closeNotificationQueue() {
  if (notificationQueue) {
    await notificationQueue.close().catch(() => {});
    notificationQueue = null;
  }
  if (queueConnection) {
    await queueConnection.quit().catch(() => {});
    queueConnection = null;
  }
}

module.exports = {
  getNotificationQueue,
  enqueueNotificationDelivery,
  hasActiveNotificationWorkers,
  scheduleTaskReminders,
  cancelTaskReminders,
  registerRepeatableSchedulers,
  closeNotificationQueue,
};
