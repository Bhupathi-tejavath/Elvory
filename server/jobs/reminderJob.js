const env = require('../config/env');
const {
  registerRepeatableSchedulers,
  hasActiveNotificationWorkers,
} = require('../queues/notificationQueue');
const {
  createNotificationWorker,
  handleDailyWeeklyScan,
  handleDeadlineFallbackScan,
} = require('../workers/notificationWorker');
const { pruneExpiredDatabaseRecords } = require('../services/cleanupService');

let embeddedWorker = null;
let embeddedWorkerConn = null;
let fallbackTimer = null;

/**
 * Registers BullMQ repeatable schedulers on API boot.
 * If no external or embedded worker is active, runs an in-process 60s scheduler fallback
 * so 10-min-before, at-time, after-pending, and daily/weekly reminders still deliver.
 */
async function startReminderJobs() {
  if (env.isTest) return;

  try {
    await registerRepeatableSchedulers();
    if (env.runEmbeddedWorker && !embeddedWorker) {
      const created = createNotificationWorker();
      embeddedWorker = created.worker;
      embeddedWorkerConn = created.connection;
      console.log('[Elvory] Embedded BullMQ notification worker started');
    }
  } catch (err) {
    console.warn('[Scheduler] Could not register BullMQ schedulers:', err.message);
  }

  // Prune stale DB records immediately on boot (non-blocking)
  pruneExpiredDatabaseRecords().catch((err) => {
    console.warn('[Cleanup] Initial DB prune error:', err.message);
  });

  if (!env.runEmbeddedWorker && !fallbackTimer) {
    let tickCount = 0;
    fallbackTimer = setInterval(async () => {
      tickCount += 1;
      try {
        const active = await hasActiveNotificationWorkers();
        if (active) return;
        const tasks = [handleDeadlineFallbackScan(), handleDailyWeeklyScan()];
        if (tickCount % 5 === 0) {
          tasks.push(pruneExpiredDatabaseRecords());
        }
        await Promise.all(tasks);
      } catch (err) {
        console.warn('[Scheduler:Fallback] Scan error:', err.message);
      }
    }, 60 * 1000);
    fallbackTimer.unref?.();
  }
}

async function stopReminderJobs() {
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
  if (embeddedWorker) {
    await embeddedWorker.close().catch(() => {});
    embeddedWorker = null;
  }
  if (embeddedWorkerConn) {
    await embeddedWorkerConn.quit().catch(() => {});
    embeddedWorkerConn = null;
  }
}

module.exports = {
  startReminderJobs,
  stopReminderJobs,
};
