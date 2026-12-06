process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const app = require('../app');
const User = require('../models/User');
const Task = require('../models/Task');
const Group = require('../models/Group');

let userToken = '';
let user2Token = '';
let adminToken = '';
let createdTaskId = '';
let createdGroupId = '';

function buildTestMongoUri(baseUri) {
  if (!baseUri || baseUri.includes('<username>') || baseUri.includes('<password>')) {
    return null;
  }
  const parsed = new URL(baseUri);
  parsed.pathname = '/taskflow_test';
  return parsed.toString();
}

let dbConnected = false;

test.before(async () => {
  const testUri = buildTestMongoUri(env.mongoUri);
  if (!testUri) {
    console.warn('[IntegrationTests] Skipping DB integration suite: configure valid credentials in MONGO_URI.');
    return;
  }
  await connectDB(testUri);
  await mongoose.connection.db.dropDatabase();
  dbConnected = true;

  // Create single admin directly for testing
  await User.create({
    name: 'Test Admin',
    username: 'test_admin',
    email: 'admin@test.local',
    password: 'AdminPassword1!',
    role: 'admin',
    isEmailVerified: true,
  });
});

test.after(async () => {
  if (dbConnected) {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  }
});

test('auth: public registration blocks admin role and allows normal user', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');
  const adminAttempt = await request(app).post('/api/auth/register').send({
    name: 'Hacker',
    username: 'hacker_admin',
    email: 'hacker@test.local',
    password: 'Password123!',
    role: 'admin',
  });
  assert.equal(adminAttempt.status, 403);

  const reg1 = await request(app).post('/api/auth/register').send({
    name: 'Alice Tester',
    username: 'alice_test',
    email: 'alice@test.local',
    password: 'Password123!',
    timezone: 'UTC',
  });
  assert.equal(reg1.status, 201);
  assert.equal(reg1.body.user.role, 'user');
  userToken = reg1.body.accessToken;

  const reg2 = await request(app).post('/api/auth/register').send({
    name: 'Bob Tester',
    username: 'bob_test',
    email: 'bob@test.local',
    password: 'Password123!',
    timezone: 'UTC',
  });
  assert.equal(reg2.status, 201);
  user2Token = reg2.body.accessToken;
});

test('auth: user cannot promote self to admin and cannot access admin routes', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');
  const promo = await request(app)
    .patch('/api/auth/profile')
    .set('Authorization', `Bearer ${userToken}`)
    .send({ role: 'admin' });
  assert.equal(promo.status, 403);

  const adminRoute = await request(app)
    .get('/api/admin/overview')
    .set('Authorization', `Bearer ${userToken}`);
  assert.equal(adminRoute.status, 403);
});

test('auth: single admin can log in and access admin overview', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');
  const loginRes = await request(app).post('/api/auth/login').send({
    identifier: 'admin@test.local',
    password: 'AdminPassword1!',
  });
  assert.equal(loginRes.status, 200);
  adminToken = loginRes.body.accessToken;

  const overview = await request(app)
    .get('/api/admin/overview')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(overview.status, 200);
  assert.equal(overview.body.stats.totalUsers, 2);
});

test('tasks & analytics: create task, subtasks, toggle completion, and verify heatmap/streak', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');
  const createRes = await request(app)
    .post('/api/tasks')
    .set('Authorization', `Bearer ${userToken}`)
    .send({
      title: 'Write integration tests',
      priority: 'high',
      dueDate: new Date().toISOString(),
      subtasks: [{ title: 'Subtask 1' }, { title: 'Subtask 2' }],
    });
  assert.equal(createRes.status, 201);
  createdTaskId = createRes.body.task._id;
  assert.equal(createRes.body.task.subtasks.length, 2);

  const toggleRes = await request(app)
    .patch(`/api/tasks/${createdTaskId}/toggle`)
    .set('Authorization', `Bearer ${userToken}`);
  assert.equal(toggleRes.status, 200);
  assert.equal(toggleRes.body.task.status, 'completed');
  assert.equal(toggleRes.body.task.completionPercentage, 100);

  const heatmapRes = await request(app)
    .get('/api/analytics/heatmap')
    .set('Authorization', `Bearer ${userToken}`);
  assert.equal(heatmapRes.status, 200);
  assert.equal(heatmapRes.body.metrics.currentStreak, 1);
  assert.equal(heatmapRes.body.metrics.totalCompletedTasks, 1);
});

test('groups: create group, enforce private access, invite & accept', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');
  const grpRes = await request(app)
    .post('/api/groups')
    .set('Authorization', `Bearer ${userToken}`)
    .send({ name: 'Alpha Squad', description: 'Private team' });
  assert.equal(grpRes.status, 201);
  createdGroupId = grpRes.body.group._id;

  // Bob cannot view private group before being invited/accepted
  const unauthorized = await request(app)
    .get(`/api/groups/${createdGroupId}`)
    .set('Authorization', `Bearer ${user2Token}`);
  assert.equal(unauthorized.status, 403);

  const inviteRes = await request(app)
    .post(`/api/groups/${createdGroupId}/invite`)
    .set('Authorization', `Bearer ${userToken}`)
    .send({ identifier: 'bob_test', role: 'member' });
  assert.equal(inviteRes.status, 201);
  const invId = inviteRes.body.invitation._id;

  const acceptRes = await request(app)
    .post(`/api/groups/invitations/${invId}/respond`)
    .set('Authorization', `Bearer ${user2Token}`)
    .send({ action: 'accept' });
  assert.equal(acceptRes.status, 200);

  const authorized = await request(app)
    .get(`/api/groups/${createdGroupId}`)
    .set('Authorization', `Bearer ${user2Token}`);
  assert.equal(authorized.status, 200);
  assert.equal(authorized.body.members.length, 2);

  // Role-based check: member cannot update workspace settings or promote roles, owner can
  const memberSettingsFail = await request(app)
    .patch(`/api/groups/${createdGroupId}`)
    .set('Authorization', `Bearer ${user2Token}`)
    .send({ name: 'Hacked Name' });
  assert.equal(memberSettingsFail.status, 403);

  const ownerSettingsOk = await request(app)
    .patch(`/api/groups/${createdGroupId}`)
    .set('Authorization', `Bearer ${userToken}`)
    .send({ settings: { allowMemberInvite: true } });
  assert.equal(ownerSettingsOk.status, 200);
  assert.equal(ownerSettingsOk.body.group.settings.allowMemberInvite, true);
});

test('cleanup: deleting task, user by admin, and self-account removes records from DB', async (t) => {
  if (!dbConnected) return t.skip('MONGO_URI not configured with live credentials');

  // Delete created task and verify removal from DB
  const delTaskRes = await request(app)
    .delete(`/api/tasks/${createdTaskId}`)
    .set('Authorization', `Bearer ${userToken}`);
  assert.equal(delTaskRes.status, 200);
  assert.equal(await Task.findById(createdTaskId), null);

  // Admin deletes Bob from DB
  const bobDoc = await User.findOne({ username: 'bob_test' });
  assert.ok(bobDoc);
  const adminDelBob = await request(app)
    .delete(`/api/admin/users/${bobDoc._id}`)
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminDelBob.status, 200);
  assert.equal(await User.findById(bobDoc._id), null);

  // Alice self-deletes her account and owned group/data
  const selfDelRes = await request(app)
    .delete('/api/auth/me')
    .set('Authorization', `Bearer ${userToken}`);
  assert.equal(selfDelRes.status, 200);
  assert.equal(await User.findOne({ username: 'alice_test' }), null);
  assert.equal(await Group.findById(createdGroupId), null);
});
