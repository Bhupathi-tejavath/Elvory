const { connectDB, disconnectDB } = require('../config/db');
const { createSingleAdmin } = require('./createAdmin');
const User = require('../models/User');
const Category = require('../models/Category');
const Task = require('../models/Task');
const SubTask = require('../models/SubTask');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const TaskComment = require('../models/TaskComment');
const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const ActivityLog = require('../models/ActivityLog');

async function seed() {
  await connectDB();
  await createSingleAdmin();

  // Global Categories
  const globalCats = [
    { name: 'Engineering', slug: 'engineering', color: '#2563EB', icon: 'code', isGlobal: true },
    { name: 'Design', slug: 'design', color: '#DB2777', icon: 'palette', isGlobal: true },
    { name: 'Health & Fitness', slug: 'health-fitness', color: '#16A34A', icon: 'heart', isGlobal: true },
    { name: 'Learning', slug: 'learning', color: '#7C3AED', icon: 'book', isGlobal: true },
    { name: 'Operations', slug: 'operations', color: '#EA580C', icon: 'settings', isGlobal: true },
  ];

  const savedCats = [];
  for (const cat of globalCats) {
    const doc = await Category.findOneAndUpdate(
      { slug: cat.slug, user: null },
      { $setOnInsert: cat },
      { upsert: true, new: true }
    );
    savedCats.push(doc);
  }

  // Sample non-admin users
  const demoUsersData = [
    {
      name: 'Alex Rivera',
      username: 'alex_dev',
      email: 'alex@taskflow.app',
      password: 'Password123!',
      timezone: 'UTC',
      dailyGoal: 5,
      isEmailVerified: true,
      bio: 'Full-stack engineer building consistent daily habits.',
    },
    {
      name: 'Maya Chen',
      username: 'maya_ui',
      email: 'maya@taskflow.app',
      password: 'Password123!',
      timezone: 'America/New_York',
      dailyGoal: 4,
      isEmailVerified: true,
      bio: 'Product designer & systems thinker.',
    },
  ];

  const users = [];
  for (const u of demoUsersData) {
    let existing = await User.findOne({ email: u.email });
    if (!existing) {
      existing = await User.create({ ...u, role: 'user' });
      await NotificationPreference.create({ user: existing._id, timezone: existing.timezone });
    }
    users.push(existing);
  }

  const [alex, maya] = users;

  // Populate historical tasks for Alex over the last 60 days for a rich contribution heatmap & streak
  const existingTaskCount = await Task.countDocuments({ user: alex._id, scope: 'personal' });
  if (existingTaskCount === 0) {
    const now = new Date();
    for (let daysAgo = 45; daysAgo >= 0; daysAgo -= 1) {
      // Leave a couple of rest days early on, keep a solid recent streak
      if (daysAgo === 30 || daysAgo === 21) continue;

      const dayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo, 14, 0, 0));
      const countForDay = (daysAgo % 3) + 1;

      for (let i = 0; i < countForDay; i += 1) {
        const isPendingToday = daysAgo === 0 && i === countForDay - 1;
        const cat = savedCats[(daysAgo + i) % savedCats.length];
        const task = await Task.create({
          title: `Daily Sprint Goal #${46 - daysAgo}.${i + 1}`,
          description: 'Seeded productivity task for contribution streak tracking.',
          scope: 'personal',
          user: alex._id,
          category: cat._id,
          categoryName: cat.name,
          tags: ['focus', cat.slug],
          priority: i === 0 ? 'high' : 'medium',
          status: isPendingToday ? 'todo' : 'completed',
          completedAt: isPendingToday ? null : dayDate,
          dueDate: dayDate,
          deadline: dayDate,
          completionPercentage: isPendingToday ? 0 : 100,
        });

        await ActivityLog.create({
          user: alex._id,
          task: task._id,
          action: isPendingToday ? 'task_created' : 'task_completed',
          description: isPendingToday
            ? `Created "${task.title}"`
            : `Completed "${task.title}"`,
          occurredAt: dayDate,
        });
      }
    }

    // Add a recurring task with subtasks for Alex
    const recurring = await Task.create({
      title: 'Review pull requests & daily standup notes',
      description: 'Keep team reviews unblocked every morning.',
      scope: 'personal',
      user: alex._id,
      category: savedCats[0]._id,
      categoryName: savedCats[0].name,
      tags: ['engineering', 'daily'],
      priority: 'critical',
      status: 'in_progress',
      dueDate: new Date(Date.now() + 4 * 3600 * 1000),
      deadline: new Date(Date.now() + 6 * 3600 * 1000),
      isRecurring: true,
      recurrence: { frequency: 'daily', interval: 1 },
      completionPercentage: 50,
    });

    await SubTask.insertMany([
      { task: recurring._id, title: 'Check CI status', isCompleted: true, completedAt: new Date(), order: 0, createdBy: alex._id },
      { task: recurring._id, title: 'Leave inline review comments', isCompleted: false, order: 1, createdBy: alex._id },
    ]);
  }

  // Collaborative Group Workspace
  let group = await Group.findOne({ slug: 'core-product-team' });
  if (!group) {
    group = await Group.create({
      name: 'Core Product Team',
      slug: 'core-product-team',
      description: 'Cross-functional engineering and UI sprint workspace.',
      avatarColor: '#2563EB',
      owner: alex._id,
      memberCount: 2,
    });

    await GroupMember.insertMany([
      { group: group._id, user: alex._id, role: 'owner', invitedBy: alex._id },
      { group: group._id, user: maya._id, role: 'admin', invitedBy: alex._id },
    ]);

    const sharedTask = await Task.create({
      title: 'Design real-time notification preferences UI',
      description: 'Ensure email, SMS, WhatsApp, and browser push toggles are responsive.',
      scope: 'group',
      user: alex._id,
      group: group._id,
      assignedTo: [maya._id],
      category: savedCats[1]._id,
      categoryName: savedCats[1].name,
      tags: ['ui', 'notifications'],
      priority: 'high',
      status: 'in_progress',
      dueDate: new Date(Date.now() + 48 * 3600 * 1000),
    });

    await TaskComment.create({
      task: sharedTask._id,
      group: group._id,
      author: maya._id,
      content: 'Wireframes are complete! Starting Tailwind implementation today.',
    });

    await Notification.create({
      user: alex._id,
      type: 'task_comment',
      title: 'New Comment on Group Task',
      message: 'Maya Chen commented on "Design real-time notification preferences UI".',
      link: `/groups/${group._id}`,
      channelsRequested: ['in_app'],
      channelsDelivered: [{ channel: 'in_app', status: 'sent', sentAt: new Date() }],
    });

    await ActivityLog.create({
      user: alex._id,
      group: group._id,
      task: sharedTask._id,
      action: 'group_created',
      description: 'Alex Rivera created Core Product Team workspace',
    });
  }

  console.log('[Seed] Sample data ready!');
  console.log('Demo User 1: alex@taskflow.app / Password123!');
  console.log('Demo User 2: maya@taskflow.app / Password123!');
  console.log(`Admin User: ${process.env.ADMIN_EMAIL || 'admin@taskflow.app'} (configured in .env)`);
}

if (require.main === module) {
  seed()
    .then(() => disconnectDB())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[Seed] Error:', err);
      await disconnectDB();
      process.exit(1);
    });
}

module.exports = { seed };
