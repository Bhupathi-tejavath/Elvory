module.exports = {
  apps: [
    {
      name: 'taskflow-api',
      cwd: './server',
      script: 'server.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        RUN_EMBEDDED_WORKER: 'false',
      },
    },
    {
      name: 'taskflow-notification-worker',
      cwd: './server',
      script: 'workers/notificationWorker.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
