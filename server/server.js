const http = require('http');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const app = require('./app');
const { initSocket, closeSocketRedis } = require('./sockets/socketManager');
const { startReminderJobs, stopReminderJobs } = require('./jobs/reminderJob');
const { closeNotificationQueue } = require('./queues/notificationQueue');

const server = http.createServer(app);
initSocket(server);

async function bootstrap() {
  await connectDB();

  await startReminderJobs();

  server.listen(env.port, () => {
    console.log(`[Elvory] Server listening on port ${env.port} (${env.nodeEnv})`);
  });
}

bootstrap().catch((err) => {
  console.error('[Elvory] Fatal startup error:', err.message);
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  console.error('[Elvory] Unhandled Rejection:', err?.message || err);
});

async function shutdown(signal) {
  console.log(`[Elvory] Received ${signal}, shutting down gracefully...`);
  await stopReminderJobs();
  await closeNotificationQueue();
  await closeSocketRedis();
  server.close(async () => {
    await disconnectDB();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
