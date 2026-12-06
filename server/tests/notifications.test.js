process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const crypto = require('node:crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { getMessaging } = require('firebase-admin/messaging');
const { Queue, Worker } = require('bullmq');

const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { createRedisConnection } = require('../config/redis');
const app = require('../app');

const User = require('../models/User');
const Task = require('../models/Task');
const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const NotificationLog = require('../models/NotificationLog');
const DeviceToken = require('../models/DeviceToken');
const ActivityLog = require('../models/ActivityLog');
const DailyStat = require('../models/DailyStat');
const { pruneExpiredDatabaseRecords } = require('../services/cleanupService');
const { getContributionHeatmap } = require('../services/analyticsService');

const { resetTransporter } = require('../services/emailService');
const {
  getFirebaseApp,
  resetFirebaseApp,
  sendFcmToUser,
} = require('../services/providers/firebaseProvider');
const {
  dispatchNotification,
  deliverNotificationChannels,
} = require('../services/notificationService');
const {
  scheduleTaskReminders,
  cancelTaskReminders,
  closeNotificationQueue,
} = require('../queues/notificationQueue');
const {
  handleDelayedTaskReminder,
  handleDailyWeeklyScan,
  handleDeadlineFallbackScan,
} = require('../workers/notificationWorker');
const { formatTimeKey, getDayOfWeekInTz } = require('../utils/dateUtils');

/**
 * Lightweight local TCP SMTP server so Nodemailer executes real SMTP transactions.
 */
function startTestSmtpServer() {
  const receivedEmails = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let current = { from: '', to: [], raw: '' };

    socket.write('220 localhost TaskFlow-Test-SMTP\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (true) {
        if (inData) {
          const endIdx = buffer.indexOf('\r\n.\r\n');
          if (endIdx === -1) break;
          current.raw += buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;
          receivedEmails.push({ ...current });
          current = { from: '', to: [], raw: '' };
          socket.write('250 2.0.0 OK queued\r\n');
          continue;
        }

        const lineIdx = buffer.indexOf('\r\n');
        if (lineIdx === -1) break;
        const line = buffer.slice(0, lineIdx);
        buffer = buffer.slice(lineIdx + 2);
        const upper = line.toUpperCase();

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (upper.startsWith('AUTH LOGIN')) {
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current.from = line.slice(10).trim();
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.to.push(line.slice(8).trim());
          socket.write('250 2.1.5 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else if (upper === 'NOOP') {
          socket.write('250 OK\r\n');
        } else if (line.length > 0 && !upper.startsWith('RSET')) {
          socket.write('235 2.7.0 OK\r\n');
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        receivedEmails,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

function buildTestMongoUri(baseUri) {
  if (!baseUri || baseUri.includes('<username>') || baseUri.includes('<password>')) {
    return null;
  }
  const parsed = new URL(baseUri);
  parsed.pathname = '/taskflow_notifications_test';
  return parsed.toString();
}

async function isRedisReachable() {
  const client = createRedisConnection('test-ping');
  try {
    const res = await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
    ]);
    return res === 'PONG';
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}

let dbConnected = false;
let redisReady = false;
let smtpServer = null;
let aliceToken = '';
let aliceUser = null;
let bobToken = '';
let bobUser = null;
let adminToken = '';

test.before(async () => {
  const testUri = buildTestMongoUri(env.mongoUri);
  if (!testUri) {
    console.warn('[NotificationTests] Skipping suite: MONGO_URI not configured.');
    return;
  }

  await connectDB(testUri);
  await mongoose.connection.db.dropDatabase();
  dbConnected = true;

  redisReady = await isRedisReachable();

  smtpServer = await startTestSmtpServer();
  env.smtp.host = '127.0.0.1';
  env.smtp.port = smtpServer.port;
  env.smtp.secure = false;
  env.smtp.user = 'test@taskflow.local';
  env.smtp.pass = 'testpass123';
  env.smtp.from = 'TaskFlow <noreply@taskflow.local>';
  resetTransporter();

  await User.create({
    name: 'Notif Admin',
    username: 'notif_admin',
    email: 'admin@test.local',
    password: 'AdminPassword1!',
    role: 'admin',
    isEmailVerified: true,
  });
});

test.after(async () => {
  resetTransporter();
  resetFirebaseApp();

  if (smtpServer) await smtpServer.close();
  await closeNotificationQueue();

  if (dbConnected) {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  }
});

test('1. Welcome, verification, resend, password reset, group invitation, and task assignment emails via Nodemailer SMTP', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured');

  const prevCount = smtpServer.receivedEmails.length;

  const regRes = await request(app).post('/api/auth/register').send({
    name: 'Notif Tester',
    username: 'notif_tester',
    email: 'notif@test.local',
    password: 'Password123!',
    timezone: 'Asia/Kolkata',
  });
  assert.equal(regRes.status, 201);
  aliceToken = regRes.body.accessToken;
  aliceUser = regRes.body.user;

  const sent = smtpServer.receivedEmails.slice(prevCount);
  assert.equal(sent.length, 2);

  const welcomeMail = sent.find((m) => m.raw.includes('Welcome to Elvory!'));
  const verifyMail = sent.find((m) => m.raw.includes('Verify your Elvory email address'));
  assert.ok(welcomeMail, 'Welcome email must be delivered via SMTP');
  assert.ok(verifyMail, 'Verification email must be delivered via SMTP');

  const unfolded = verifyMail.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  const match = unfolded.match(/\/verify-email\?token=([a-f0-9]+)/i);
  assert.ok(match && match[1], 'Verification email must contain verification token URL');

  const verifyRes = await request(app).post('/api/auth/verify-email').send({ token: match[1] });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.body.user.isEmailVerified, true);

  const emailLogs = await NotificationLog.find({ user: aliceUser._id, channel: 'email' });
  assert.ok(emailLogs.some((l) => l.eventType === 'welcome_email' && l.status === 'sent'));
  assert.ok(emailLogs.some((l) => l.eventType === 'email_verification' && l.status === 'sent'));

  // Register second user Bob to test resend, group invitation, and task assignment emails
  const reg2 = await request(app).post('/api/auth/register').send({
    name: 'Second User',
    username: 'second_user',
    email: 'second@test.local',
    password: 'Password123!',
    timezone: 'UTC',
  });
  assert.equal(reg2.status, 201);
  bobToken = reg2.body.accessToken;
  bobUser = reg2.body.user;

  const countBeforeResend = smtpServer.receivedEmails.length;
  const resendRes = await request(app)
    .post('/api/auth/resend-verification')
    .set('Authorization', `Bearer ${bobToken}`);
  assert.equal(resendRes.status, 200);
  assert.equal(smtpServer.receivedEmails.length, countBeforeResend + 1);

  // Forgot & reset password email
  const countBeforeReset = smtpServer.receivedEmails.length;
  const forgotRes = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'notif@test.local' });
  assert.equal(forgotRes.status, 200);
  assert.equal(smtpServer.receivedEmails.length, countBeforeReset + 1);

  const resetRaw = smtpServer.receivedEmails[smtpServer.receivedEmails.length - 1].raw
    .replace(/=\r?\n/g, '')
    .replace(/=3D/g, '=');
  const resetMatch = resetRaw.match(/\/reset-password\?token=([a-f0-9]+)/i);
  assert.ok(resetMatch && resetMatch[1]);

  const resetRes = await request(app).post('/api/auth/reset-password').send({
    token: resetMatch[1],
    password: 'NewPassword123!',
  });
  assert.equal(resetRes.status, 200);

  const loginNewRes = await request(app).post('/api/auth/login').send({
    identifier: 'notif@test.local',
    password: 'NewPassword123!',
  });
  assert.equal(loginNewRes.status, 200);
  aliceToken = loginNewRes.body.accessToken;

  // Group invitation email (existing user + external email) & task assignment email
  const grpRes = await request(app)
    .post('/api/groups')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ name: 'Editorial Core' });
  assert.equal(grpRes.status, 201);
  const groupId = grpRes.body.group._id;

  const countBeforeInvite = smtpServer.receivedEmails.length;
  const invRes = await request(app)
    .post(`/api/groups/${groupId}/invite`)
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ identifier: 'second_user', role: 'member' });
  assert.equal(invRes.status, 201);
  assert.equal(smtpServer.receivedEmails.length, countBeforeInvite + 1);
  assert.ok(
    smtpServer.receivedEmails[smtpServer.receivedEmails.length - 1].raw.includes('Group Workspace Invitation')
  );

  // Accept invite as Bob, then assign a group task to Bob -> triggers task_assigned email
  const myInvRes = await request(app)
    .get('/api/groups/invitations/me')
    .set('Authorization', `Bearer ${bobToken}`);
  const invId = myInvRes.body.invitations[0]._id;
  await request(app)
    .post(`/api/groups/invitations/${invId}/respond`)
    .set('Authorization', `Bearer ${bobToken}`)
    .send({ action: 'accept' });

  const countBeforeAssign = smtpServer.receivedEmails.length;
  const taskAssignRes = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({
      title: 'Review Launch Checklist',
      scope: 'group',
      group: groupId,
      assignedTo: [bobUser._id],
    });
  assert.equal(taskAssignRes.status, 201);
  assert.equal(smtpServer.receivedEmails.length, countBeforeAssign + 1);
  assert.ok(
    smtpServer.receivedEmails[smtpServer.receivedEmails.length - 1].raw.includes('New Task Assigned')
  );
});

test('2. Firebase push notifications on Android and Desktop Web, permission enforcement, and invalid token cleanup', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured');

  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  env.firebase.projectId = 'taskflow-test-project';
  env.firebase.clientEmail = 'firebase-adminsdk@taskflow-test-project.iam.gserviceaccount.com';
  env.firebase.privateKey = privateKey;
  resetFirebaseApp();

  const fbApp = getFirebaseApp();
  assert.ok(fbApp, 'Firebase Admin app should initialize with service account credentials');

  const messagingInstance = getMessaging(fbApp);
  const origSend = messagingInstance.send.bind(messagingInstance);
  const origMulticast = messagingInstance.sendEachForMulticast.bind(messagingInstance);

  const capturedPayloads = [];
  messagingInstance.send = async () => 'dry-run-ok';
  messagingInstance.sendEachForMulticast = async (msg) => {
    capturedPayloads.push(msg);
    return {
      successCount: msg.tokens.length === 2 ? 1 : msg.tokens.length,
      failureCount: msg.tokens.length === 2 ? 1 : 0,
      responses: msg.tokens.map((_tok, i) =>
        msg.tokens.length === 2 && i === 1
          ? {
              success: false,
              error: { code: 'messaging/registration-token-not-registered', message: 'Not registered' },
            }
          : { success: true, messageId: `projects/taskflow/messages/msg_${i}` }
      ),
    };
  };

  try {
    // Reject invalid device token format
    const badRes = await request(app)
      .post('/api/notifications/devices')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ token: 'bad token with spaces', platform: 'android' });
    assert.equal(badRes.status, 400);

    // Without push permission/consent, push channel MUST NOT be dispatched
    const blockedPush = await dispatchNotification({
      userId: aliceUser._id,
      type: 'test_notification',
      title: 'Blocked Push',
      message: 'Should respect permission',
      forcedChannels: ['push'],
    });
    assert.equal(blockedPush, null);
    assert.equal(capturedPayloads.length, 0);

    // Register Android token (grants push opt-in)
    const androidToken = 'fcm_android_token_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789';
    const regAndroid = await request(app)
      .post('/api/notifications/devices')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ token: androidToken, platform: 'android', deviceName: 'Pixel 8' });
    assert.equal(regAndroid.status, 201);
    assert.equal(regAndroid.body.device.platform, 'android');

    // Register Desktop Web token
    const desktopToken = 'fcm_desktop_token_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789';
    const regDesktop = await request(app)
      .post('/api/notifications/devices')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ token: desktopToken, platform: 'web', deviceName: 'Desktop (Chrome)' });
    assert.equal(regDesktop.status, 201);
    assert.equal(regDesktop.body.device.platform, 'web');

    // Dispatch push notification to both Android & Desktop
    const pushRes = await sendFcmToUser({
      userId: aliceUser._id,
      title: 'Push Test',
      body: 'Testing Android + Desktop FCM',
      link: '/tasks',
      data: { type: 'test_notification', throwOnFailure: true },
    });

    // Provider acceptance reports 'sent' (never falsely claims confirmed device delivery)
    assert.equal(pushRes.status, 'sent');
    assert.equal(capturedPayloads.length, 1);
    assert.equal(capturedPayloads[0].tokens.length, 2);
    assert.equal(capturedPayloads[0].android.priority, 'high');
    assert.equal(capturedPayloads[0].webpush.headers.Urgency, 'high');
    assert.equal(capturedPayloads[0].data.throwOnFailure, undefined);
    assert.equal(capturedPayloads[0].data.link, '/tasks');

    // Verify the unregistered Desktop token was automatically deactivated
    const desktopDoc = await DeviceToken.findOne({ token: desktopToken });
    assert.equal(desktopDoc.isActive, false);

    // Remove remaining Android token by raw value endpoint
    const delRes = await request(app)
      .delete('/api/notifications/devices/by-token')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ token: androidToken });
    assert.equal(delRes.status, 200);
  } finally {
    messagingInstance.send = origSend;
    messagingInstance.sendEachForMulticast = origMulticast;
  }
});

test('3. Removed SMS/WhatsApp endpoints return 404 and preferences expose only Email + Push + In-App', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured');

  const smsGone = await request(app)
    .post('/api/notifications/phone/send-code')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ phone: '+15551234567' });
  assert.equal(smsGone.status, 404);

  const waGone = await request(app)
    .post('/api/notifications/whatsapp/consent')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ optIn: true });
  assert.equal(waGone.status, 404);

  const prefRes = await request(app)
    .get('/api/notifications/preferences')
    .set('Authorization', `Bearer ${aliceToken}`);
  assert.equal(prefRes.status, 200);
  assert.equal(prefRes.body.preferences.deadlineLeadMinutes, 10);
  assert.deepEqual(Object.keys(prefRes.body.providerStatus).sort(), ['email', 'push']);
  assert.equal(prefRes.body.preferences.channels.sms, undefined);
  assert.equal(prefRes.body.preferences.channels.whatsapp, undefined);

  // Update user settings (events, reminderTime, timezone, email toggle)
  const updRes = await request(app)
    .patch('/api/notifications/preferences')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({
      channels: { email: true, push: false },
      events: { weekly_summary: true, task_overdue: true },
      reminderTime: '08:30',
      timezone: 'Asia/Kolkata',
    });
  assert.equal(updRes.status, 200);
  assert.equal(updRes.body.preferences.reminderTime, '08:30');
  assert.equal(updRes.body.preferences.timezone, 'Asia/Kolkata');

  // Normal users are NOT allowed to send test notifications or test emails (403 Forbidden)
  const userBlockedNotifTest = await request(app)
    .post('/api/notifications/test')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ channels: ['in_app', 'email'], title: 'Blocked', message: 'Should fail for normal user' });
  assert.equal(userBlockedNotifTest.status, 403);

  const userBlockedAdminTest = await request(app)
    .post('/api/admin/notifications/test')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ channels: ['email'], targetEmail: 'other@test.local' });
  assert.equal(userBlockedAdminTest.status, 403);

  // Admin logs in and CAN send test notifications & test emails
  const adminLogin = await request(app).post('/api/auth/login').send({
    identifier: 'admin@test.local',
    password: 'AdminPassword1!',
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.accessToken;

  // Test notification rejects legacy sms/whatsapp channels even for admin
  const badTestRes = await request(app)
    .post('/api/notifications/test')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ channels: ['sms'] });
  assert.equal(badTestRes.status, 400);

  // Live test notification on in_app + email succeeds for admin
  const okTestRes = await request(app)
    .post('/api/notifications/test')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ channels: ['in_app', 'email'], title: 'Live Test', message: 'Checking email & in-app' });
  assert.equal(okTestRes.status, 200);
  assert.equal(okTestRes.body.logs.find((l) => l.channel === 'email').status, 'sent');
  assert.equal(okTestRes.body.logs.find((l) => l.channel === 'in_app').status, 'sent');

  // Admin direct email test via /api/admin/notifications/test succeeds
  const adminDirectEmailRes = await request(app)
    .post('/api/admin/notifications/test')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      targetEmail: 'notif@test.local',
      channels: ['email'],
      title: 'Admin Direct Mail',
      message: 'Testing direct SMTP delivery from Admin Console',
    });
  assert.equal(adminDirectEmailRes.status, 200);
  assert.equal(adminDirectEmailRes.body.logs[0].status, 'sent');
  assert.equal(adminDirectEmailRes.body.logs[0].recipient, 'notif@test.local');
});

test('4. Scheduled deadline/overdue reminders, weekly summaries, completed/deleted guards, and duplicate prevention', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured');

  const futureDeadline = new Date(Date.now() + 45 * 60 * 1000);
  const task = await Task.create({
    title: 'Submit Architecture Spec',
    user: aliceUser._id,
    status: 'todo',
    deadline: futureDeadline,
  });

  const smtpBeforeReminder = smtpServer.receivedEmails.length;
  const res1 = await handleDelayedTaskReminder({
    taskId: String(task._id),
    reminderKind: 'approaching',
  });
  assert.equal(res1.processed, true);
  assert.equal(smtpServer.receivedEmails.length, smtpBeforeReminder + 1);

  const approachingNotifs = await Notification.find({
    user: aliceUser._id,
    type: 'task_deadline_approaching',
    'metadata.taskId': String(task._id),
  });
  assert.equal(approachingNotifs.length, 1);
  assert.ok(approachingNotifs[0].message.includes('Asia/Kolkata'));

  // Fallback scan must NOT duplicate approaching reminder
  await handleDeadlineFallbackScan(new Date());
  const afterFallback = await Notification.find({
    user: aliceUser._id,
    type: 'task_deadline_approaching',
    'metadata.taskId': String(task._id),
  });
  assert.equal(afterFallback.length, 1);

  // At-task-time reminder (task_due_now) email & notification
  const smtpBeforeAtTime = smtpServer.receivedEmails.length;
  const atTimeRes = await handleDelayedTaskReminder({
    taskId: String(task._id),
    reminderKind: 'at_time',
  });
  assert.equal(atTimeRes.processed, true);
  assert.equal(smtpServer.receivedEmails.length, smtpBeforeAtTime + 1);
  const atTimeNotif = await Notification.findOne({
    user: aliceUser._id,
    type: 'task_due_now',
    'metadata.taskId': String(task._id),
  });
  assert.ok(atTimeNotif);

  // Clicking "Okay" acknowledges & marks notification read in DB
  const ackRes = await request(app)
    .patch(`/api/notifications/${atTimeNotif._id}/read`)
    .set('Authorization', `Bearer ${aliceToken}`);
  assert.equal(ackRes.status, 200);
  assert.equal(ackRes.body.notification.isRead, true);
  assert.ok(ackRes.body.notification.acknowledgedAt);

  // Completing a task triggers task_completed notification & email
  const compTaskRes = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${aliceToken}`)
    .send({ title: 'Completion Alert Task' });
  assert.equal(compTaskRes.status, 201);
  const smtpBeforeComplete = smtpServer.receivedEmails.length;
  const toggleComp = await request(app)
    .patch(`/api/tasks/${compTaskRes.body.task._id}/toggle`)
    .set('Authorization', `Bearer ${aliceToken}`);
  assert.equal(toggleComp.status, 200);
  assert.equal(smtpServer.receivedEmails.length, smtpBeforeComplete + 1);
  const compNotif = await Notification.findOne({
    user: aliceUser._id,
    type: 'task_completed',
    'metadata.taskId': String(compTaskRes.body.task._id),
  });
  assert.ok(compNotif);

  // Deleting notification removes both Notification and NotificationLog from DB
  const delNotifRes = await request(app)
    .delete(`/api/notifications/${compNotif._id}`)
    .set('Authorization', `Bearer ${aliceToken}`);
  assert.equal(delNotifRes.status, 200);
  assert.equal(await Notification.findById(compNotif._id), null);
  assert.equal(await NotificationLog.countDocuments({ notification: compNotif._id }), 0);

  // Overdue task alert email & notification
  const overdueTask = await Task.create({
    title: 'Overdue Audit Item',
    user: aliceUser._id,
    status: 'todo',
    deadline: new Date(Date.now() - 2 * 60 * 60 * 1000),
  });
  const smtpBeforeOverdue = smtpServer.receivedEmails.length;
  await handleDelayedTaskReminder({
    taskId: String(overdueTask._id),
    reminderKind: 'overdue',
  });
  assert.equal(smtpServer.receivedEmails.length, smtpBeforeOverdue + 1);
  await overdueTask.deleteOne();

  // Completed & deleted tasks are skipped
  task.status = 'completed';
  task.completedAt = new Date();
  await task.save();
  const completedSkip = await handleDelayedTaskReminder({
    taskId: String(task._id),
    reminderKind: 'overdue',
  });
  assert.equal(completedSkip.skipped, true);

  const deletedId = String(task._id);
  await task.deleteOne();
  const deletedSkip = await handleDelayedTaskReminder({
    taskId: deletedId,
    reminderKind: 'approaching',
  });
  assert.equal(deletedSkip.skipped, true);

  // Daily reminder & weekly summary email in user's timezone
  const now = new Date('2026-12-06T03:35:00.000Z');
  await Task.create({
    title: 'Pending Daily Task',
    user: aliceUser._id,
    status: 'todo',
  });
  await NotificationPreference.updateOne(
    { user: aliceUser._id },
    {
      $set: {
        timezone: 'Asia/Kolkata',
        reminderTime: formatTimeKey(now, 'Asia/Kolkata'),
        weeklySummaryDay: getDayOfWeekInTz(now, 'Asia/Kolkata'),
        'events.daily_reminder': true,
        'events.weekly_summary': true,
      },
    }
  );

  const smtpBeforeWeekly = smtpServer.receivedEmails.length;
  const scanRes = await handleDailyWeeklyScan(now);
  assert.ok(scanRes.dispatched >= 2);
  assert.equal(smtpServer.receivedEmails.length, smtpBeforeWeekly + 2);
  assert.equal(await Notification.countDocuments({ user: aliceUser._id, type: 'daily_reminder' }), 1);
  assert.equal(await Notification.countDocuments({ user: aliceUser._id, type: 'weekly_summary' }), 1);

  // Re-running scan in same window must NOT duplicate
  await handleDailyWeeklyScan(now);
  assert.equal(await Notification.countDocuments({ user: aliceUser._id, type: 'daily_reminder' }), 1);
  assert.equal(await Notification.countDocuments({ user: aliceUser._id, type: 'weekly_summary' }), 1);
});

test('5. BullMQ + Redis delayed job scheduling, cancellation, and retry without duplicate email/push sends', async (t) => {
  if (!dbConnected || !redisReady) {
    return t.skip('MongoDB or Redis unavailable');
  }

  const prevIsTest = env.isTest;
  env.isTest = false;

  const queueConn = createRedisConnection('test-bull-q');
  const workerConn = createRedisConnection('test-bull-w');
  const testQueueName = `taskflow-notif-test-${Date.now()}`;
  const testQueue = new Queue(testQueueName, { connection: queueConn });

  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  env.firebase.projectId = 'taskflow-test-project';
  env.firebase.clientEmail = 'firebase-adminsdk@taskflow-test-project.iam.gserviceaccount.com';
  env.firebase.privateKey = privateKey;
  resetFirebaseApp();

  const fbApp = getFirebaseApp();
  const messagingInstance = getMessaging(fbApp);
  const origMulticast = messagingInstance.sendEachForMulticast.bind(messagingInstance);

  let pushAttempts = 0;
  messagingInstance.sendEachForMulticast = async (msg) => {
    pushAttempts += 1;
    if (pushAttempts === 1) {
      throw new Error('Simulated transient FCM 503');
    }
    return {
      successCount: msg.tokens.length,
      failureCount: 0,
      responses: msg.tokens.map((_, i) => ({ success: true, messageId: `msg_retry_${i}` })),
    };
  };

  try {
    const deadlineTask = await Task.create({
      title: 'BullMQ Scheduled Task',
      user: aliceUser._id,
      status: 'todo',
      deadline: new Date(Date.now() + 2 * 60 * 60 * 1000),
    });
    await scheduleTaskReminders(deadlineTask, 60);
    await cancelTaskReminders(deadlineTask._id);
    await deadlineTask.deleteOne();

    const retryToken = 'fcm_retry_token_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789';
    await DeviceToken.create({
      user: aliceUser._id,
      token: retryToken,
      platform: 'android',
      deviceName: 'Pixel Retry Test',
      isActive: true,
    });
    await NotificationPreference.updateOne(
      { user: aliceUser._id },
      { $set: { 'channels.email': true, 'channels.push': true, 'consent.pushOptIn': true } }
    );

    const smtpCountBefore = smtpServer.receivedEmails.length;
    const notif = await Notification.create({
      user: aliceUser._id,
      type: 'task_overdue',
      title: 'Retry Test Alert',
      message: 'Verify idempotent retry',
      channelsRequested: ['email', 'push'],
      status: 'pending',
    });

    let completedResolve;
    const jobCompletedPromise = new Promise((res, rej) => {
      completedResolve = { res, rej };
    });

    const worker = new Worker(
      testQueueName,
      async (job) =>
        deliverNotificationChannels({
          ...job.data,
          attempt: job.attemptsMade + 1,
        }),
      { connection: workerConn }
    );

    worker.on('completed', (job) => completedResolve.res(job));
    worker.on('failed', (job, err) => {
      if (job.attemptsMade >= 3) completedResolve.rej(err);
    });

    await testQueue.add(
      'deliver-notification',
      {
        notificationId: String(notif._id),
        userId: String(aliceUser._id),
        channels: ['email', 'push'],
        type: 'task_overdue',
        title: 'Retry Test Alert',
        message: 'Verify idempotent retry',
        metadata: { throwOnFailure: true },
      },
      {
        attempts: 3,
        backoff: { type: 'fixed', delay: 150 },
      }
    );

    await jobCompletedPromise;
    await worker.close();

    // Email was sent ONLY ONCE across both attempts!
    assert.equal(smtpServer.receivedEmails.length, smtpCountBefore + 1);
    assert.equal(pushAttempts, 2);

    const logs = await NotificationLog.find({ notification: notif._id });
    assert.equal(logs.length, 2);
    assert.equal(logs.find((l) => l.channel === 'email').status, 'sent');
    assert.equal(logs.find((l) => l.channel === 'push').status, 'sent');
    assert.equal(logs.find((l) => l.channel === 'push').attempt, 2);

    const freshNotif = await Notification.findById(notif._id);
    assert.equal(freshNotif.status, 'sent');
  } finally {
    messagingInstance.sendEachForMulticast = origMulticast;
    env.isTest = prevIsTest;
    await testQueue.obliterate({ force: true }).catch(() => {});
    await testQueue.close().catch(() => {});
    await queueConn.quit().catch(() => {});
    await workerConn.quit().catch(() => {});
  }
});

test('6. Automatic DB pruning removes seen notifications (10m), old activity (12h), and completed tasks while keeping DailyStat streak counts', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured');

  const now = new Date();
  const elevenMinAgo = new Date(now.getTime() - 11 * 60 * 1000);
  const twoMinAgo = new Date(now.getTime() - 2 * 60 * 1000);
  const thirteenHoursAgo = new Date(now.getTime() - 13 * 60 * 60 * 1000);
  const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);

  // 1. Notifications: read > 10m should be purged; read < 10m and unread should remain; unread sorted first
  const [oldReadNotif, freshReadNotif, unreadNotif] = await Notification.create([
    {
      user: bobUser._id,
      type: 'system_alert',
      title: 'Old Seen Alert',
      message: 'Should be purged',
      isRead: true,
      readAt: elevenMinAgo,
    },
    {
      user: bobUser._id,
      type: 'system_alert',
      title: 'Recent Seen Alert',
      message: 'Should remain for now',
      isRead: true,
      readAt: twoMinAgo,
    },
    {
      user: bobUser._id,
      type: 'system_alert',
      title: 'Unread Alert',
      message: 'Should stay and sort first',
      isRead: false,
    },
  ]);

  const listRes = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${bobToken}`);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.notifications[0]._id, String(unreadNotif._id));

  // 2. Activity history: > 12h purged, < 12h retained
  const [oldAct, freshAct] = await ActivityLog.create([
    {
      user: bobUser._id,
      action: 'task_completed',
      description: 'Old activity > 12h',
      occurredAt: thirteenHoursAgo,
    },
    {
      user: bobUser._id,
      action: 'task_created',
      description: 'Recent activity < 12h',
      occurredAt: twoHoursAgo,
    },
  ]);

  // 3. Completed tasks > 12h archived into DailyStat counts & deleted from Task
  const oldCompletedTask = await Task.create({
    title: 'Archived Streak Task',
    user: bobUser._id,
    scope: 'personal',
    status: 'completed',
    completedAt: thirteenHoursAgo,
    dueDate: thirteenHoursAgo,
  });

  const pruneResult = await pruneExpiredDatabaseRecords(now);
  assert.ok(pruneResult.deletedNotifications >= 1);
  assert.ok(pruneResult.deletedActivities >= 1);
  assert.ok(pruneResult.archivedTasks >= 1);

  assert.equal(await Notification.findById(oldReadNotif._id), null);
  assert.ok(await Notification.findById(freshReadNotif._id));
  assert.ok(await Notification.findById(unreadNotif._id));

  assert.equal(await ActivityLog.findById(oldAct._id), null);
  assert.ok(await ActivityLog.findById(freshAct._id));

  assert.equal(await Task.findById(oldCompletedTask._id), null);

  const statDocs = await DailyStat.find({ user: bobUser._id });
  assert.equal(statDocs.length, 1);
  assert.equal(statDocs[0].completedCount, 1);
  assert.equal(statDocs[0].totalCount, 1);

  const heatmap = await getContributionHeatmap(bobUser._id, 'UTC');
  assert.ok(heatmap.metrics.totalCompletedTasks >= 1);
  assert.ok(heatmap.metrics.longestStreak >= 1);
});
