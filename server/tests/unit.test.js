const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isLeapYear,
  getDaysInYear,
  getYearDateKeys,
  addDaysToDateKey,
  formatDateKey,
  formatDateTimeInTz,
  isWithinReminderWindow,
} = require('../utils/dateUtils');
const { sanitizeObject } = require('../utils/sanitize');
const { getIntensityLevel } = require('../services/analyticsService');
const { connectDB, maskMongoUri } = require('../config/db');
const {
  escapeHtml,
  normalizeSmtpPassword,
  parseFromHeader,
  sendViaHttpApi,
} = require('../services/emailService');
const { sanitizeFcmData, buildMulticastMessage } = require('../services/providers/firebaseProvider');
const env = require('../config/env');
const { isOriginAllowed, normalizeOrigin } = require('../config/cors');
const request = require('supertest');
const app = require('../app');

test('leap year and year calendar keys', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2026), false);
  assert.equal(getDaysInYear(2024), 366);
  assert.equal(getDaysInYear(2026), 365);
  assert.equal(getYearDateKeys(2024).length, 366);
  assert.equal(getYearDateKeys(2026).length, 365);
});

test('calendar date arithmetic and timezone formatting', () => {
  assert.equal(addDaysToDateKey('2026-02-28', 1), '2026-03-01');
  assert.equal(addDaysToDateKey('2024-02-28', 1), '2024-02-29');
  const utcMidnight = new Date('2026-06-15T23:30:00.000Z');
  assert.equal(formatDateKey(utcMidnight, 'UTC'), '2026-06-15');
  assert.equal(formatDateKey(utcMidnight, 'Asia/Kolkata'), '2026-06-16');
});

test('heatmap intensity mapping matches specification', () => {
  assert.equal(getIntensityLevel(0, 0), 0);
  assert.equal(getIntensityLevel(20, 1), 1);
  assert.equal(getIntensityLevel(45, 2), 2);
  assert.equal(getIntensityLevel(60, 3), 3);
  assert.equal(getIntensityLevel(90, 4), 4);
  assert.equal(getIntensityLevel(100, 2), 5);
});

test('mongo operator sanitizer strips $ and dotted keys deeply', () => {
  const dirty = {
    title: 'Safe',
    $where: 'malicious()',
    nested: { $gt: '', 'user.role': 'admin', ok: 1 },
  };
  const clean = sanitizeObject(dirty);
  assert.deepEqual(clean, { title: 'Safe', nested: { ok: 1 } });
});

test('database config masks credentials and validates MONGO_URI', async () => {
  assert.equal(
    maskMongoUri('mongodb+srv://alice:SuperSecret123@cluster0.mongodb.net/taskflow'),
    'mongodb+srv://alice:***@cluster0.mongodb.net/taskflow'
  );
  assert.equal(
    maskMongoUri('mongodb://root:pass123@127.0.0.1:27017/taskflow?authSource=admin'),
    'mongodb://root:***@127.0.0.1:27017/taskflow?authSource=admin'
  );

  await assert.rejects(() => connectDB(''), /MONGO_URI environment variable is missing/);
  await assert.rejects(() => connectDB('postgres://localhost:5432/db'), /Invalid MONGO_URI format/);
});

test('timezone reminder window and datetime formatting helpers', () => {
  const dt = new Date('2026-06-15T18:30:00.000Z');
  assert.equal(formatDateTimeInTz(dt, 'Asia/Kolkata'), '2026-06-16 00:00 (Asia/Kolkata)');
  assert.equal(isWithinReminderWindow('09:00', '09:00', 15), true);
  assert.equal(isWithinReminderWindow('09:14', '09:00', 15), true);
  assert.equal(isWithinReminderWindow('09:15', '09:00', 15), false);
  assert.equal(isWithinReminderWindow('08:59', '09:00', 15), false);
});

test('email HTML escaping and FCM payload builder sanitize internal fields', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');

  const clean = sanitizeFcmData({
    type: 'task_overdue',
    throwOnFailure: true,
    useTemplate: false,
    inAppEmitted: true,
    from: 'forbidden',
    'google.internal': 'x',
    count: 3,
  });
  assert.deepEqual(clean, { type: 'task_overdue', count: '3' });

  const msg = buildMulticastMessage({
    tokenStrings: ['tok_android_12345678901234567890'],
    title: 'Deadline',
    body: 'Due soon',
    link: '/tasks',
    data: { type: 'task_deadline_approaching', notificationId: 'notif_123', throwOnFailure: true },
  });
  assert.equal(msg.android.priority, 'high');
  assert.equal(msg.android.ttl, 900 * 1000);
  assert.equal(msg.android.notification.channelId, 'taskflow_default');
  assert.equal(msg.webpush.headers.Urgency, 'high');
  assert.equal(msg.webpush.headers.TTL, '900');
  assert.equal(msg.webpush.notification.icon, '/icon-192.png');
  assert.equal(msg.webpush.notification.badge, '/icon-192.png');
  assert.equal(msg.webpush.notification.tag, 'elvory-notif_123');
  assert.equal(msg.webpush.notification.renotify, false);
  assert.equal(msg.data.throwOnFailure, undefined);
  assert.equal(msg.data.link, '/tasks');

  assert.equal(normalizeSmtpPassword('smtp.gmail.com', '"abcd efgh ijkl mnop"'), 'abcdefghijklmnop');
  assert.equal(normalizeSmtpPassword('smtp.custom.dev', 'my secret pass'), 'my secret pass');
  assert.equal(env.clientUrl.endsWith('/'), false);
  assert.deepEqual(parseFromHeader('"Elvory <team@elvory.app>"'), {
    name: 'Elvory',
    email: 'team@elvory.app',
  });
  assert.deepEqual(parseFromHeader('alerts@elvory.app'), {
    name: 'Elvory',
    email: 'alerts@elvory.app',
  });
});

test('Brevo HTTP API sends transactional email payload and handles errors cleanly', async () => {
  const prevFetch = globalThis.fetch;
  const prevBrevoKey = env.emailApi.brevoApiKey;
  const prevProvider = env.emailApi.provider;
  const prevFrom = env.smtp.from;

  try {
    let capturedRequest = null;
    globalThis.fetch = async (url, init) => {
      capturedRequest = { url, init, body: JSON.parse(init.body) };
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: '<brevo-msg-123@smtp-relay.mailin.fr>' }),
      };
    };

    env.emailApi.brevoApiKey = 'xkeysib-test-key';
    env.emailApi.provider = 'brevo';
    env.smtp.from = 'Elvory <sender@gmail.com>';

    const res = await sendViaHttpApi({
      to: 'recipient@example.com',
      subject: 'Brevo Test',
      html: '<p>Hello Brevo</p>',
    });

    assert.equal(capturedRequest.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(capturedRequest.init.headers['api-key'], 'xkeysib-test-key');
    assert.deepEqual(capturedRequest.body.sender, { name: 'Elvory', email: 'sender@gmail.com' });
    assert.deepEqual(capturedRequest.body.to, [{ email: 'recipient@example.com' }]);
    assert.equal(res.delivered, true);
    assert.equal(res.status, 'sent');
    assert.equal(res.providerMessageId, '<brevo-msg-123@smtp-relay.mailin.fr>');

    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ code: 'unauthorized', message: 'Key not found' }),
    });
    await assert.rejects(
      () => sendViaHttpApi({ to: 'a@b.com', subject: 'Fail', html: '<p>x</p>' }),
      /unauthorized: Key not found/
    );
  } finally {
    globalThis.fetch = prevFetch;
    env.emailApi.brevoApiKey = prevBrevoKey;
    env.emailApi.provider = prevProvider;
    env.smtp.from = prevFrom;
  }
});

test('CORS helper normalizes trailing slashes, multi-origin lists, and Vercel preview URLs', async () => {
  const prevClientUrl = process.env.CLIENT_URL;
  const prevCorsOrigins = process.env.CORS_ORIGINS;
  try {
    process.env.CLIENT_URL = 'https://elvory.vercel.app/';
    process.env.CORS_ORIGINS = 'https://custom.elvory.app/, http://localhost:5173';

    assert.equal(normalizeOrigin('https://elvory.vercel.app/'), 'https://elvory.vercel.app');
    assert.equal(isOriginAllowed('https://elvory.vercel.app'), true);
    assert.equal(isOriginAllowed('https://elvory-git-main-user.vercel.app'), true);
    assert.equal(isOriginAllowed('https://custom.elvory.app'), true);
    assert.equal(isOriginAllowed('http://localhost:5173'), true);
    assert.equal(isOriginAllowed('https://evil.example.com'), false);

    const preflightReg = await request(app)
      .options('/api/auth/register')
      .set('Origin', 'https://elvory.vercel.app')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type');
    assert.equal(preflightReg.status, 204);
    assert.equal(preflightReg.headers['access-control-allow-origin'], 'https://elvory.vercel.app');
    assert.equal(preflightReg.headers['access-control-allow-credentials'], 'true');

    const preflightLogin = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://elvory-preview123.vercel.app')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type');
    assert.equal(preflightLogin.status, 204);
    assert.equal(
      preflightLogin.headers['access-control-allow-origin'],
      'https://elvory-preview123.vercel.app'
    );
  } finally {
    if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = prevClientUrl;
    if (prevCorsOrigins === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = prevCorsOrigins;
  }
});
