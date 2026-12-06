const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const NotificationPreference = require('../models/NotificationPreference');
const AppSetting = require('../models/AppSetting');

/**
 * Secure single-administrator provisioning script.
 * Reads credentials exclusively from environment variables.
 */
async function createSingleAdmin() {
  await connectDB();

  const existingAdmin = await User.findOne({ role: 'admin' });
  if (existingAdmin) {
    console.log(`[AdminSetup] Single administrator already exists: ${existingAdmin.email} (${existingAdmin.username})`);
    return existingAdmin;
  }

  const { name, username, email, password } = env.admin;
  if (!email || !password || password.length < 8) {
    throw new Error('ADMIN_EMAIL and a strong ADMIN_PASSWORD (min 8 chars) must be set in environment variables.');
  }

  const admin = await User.create({
    name,
    username,
    email,
    password,
    role: 'admin',
    isEmailVerified: true,
    timezone: 'UTC',
    status: 'active',
  });

  await NotificationPreference.create({
    user: admin._id,
    timezone: 'UTC',
  });

  await AppSetting.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global', updatedBy: admin._id } },
    { upsert: true, new: true }
  );

  console.log(`[AdminSetup] Created single administrator account: ${admin.email}`);
  return admin;
}

if (require.main === module) {
  createSingleAdmin()
    .then(() => disconnectDB())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[AdminSetup] Failed:', err.message);
      await disconnectDB();
      process.exit(1);
    });
}

module.exports = { createSingleAdmin };
