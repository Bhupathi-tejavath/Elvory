const Task = require('../models/Task');
const GroupMember = require('../models/GroupMember');
const ActivityLog = require('../models/ActivityLog');
const DailyStat = require('../models/DailyStat');
const {
  safeTimezone,
  formatDateKey,
  getYearDateKeys,
  addDaysToDateKey,
} = require('../utils/dateUtils');

/**
 * Maps a completion percentage (0..100) to intensity level (0..5).
 * 0% -> 0 (gray)
 * 1-25% -> 1 (light)
 * 26-50% -> 2 (medium-light)
 * 51-75% -> 3 (medium)
 * 76-99% -> 4 (strong)
 * 100% -> 5 (special highlighted green)
 */
function getIntensityLevel(percentage, completedCount) {
  if (!completedCount || percentage <= 0) return 0;
  if (percentage >= 100) return 5;
  if (percentage >= 76) return 4;
  if (percentage >= 51) return 3;
  if (percentage >= 26) return 2;
  return 1;
}

/**
 * Builds daily task buckets in the user's timezone by merging live Task records
 * with lightweight DailyStat counters (retained after completed tasks are pruned).
 */
async function buildUserDailyStats(userId, timezone = 'UTC') {
  const tz = safeTimezone(timezone);
  const todayKey = formatDateKey(new Date(), tz);

  // Include personal tasks owned by user AND group tasks assigned to user, plus archived daily counters
  const [tasks, archivedStats] = await Promise.all([
    Task.find({
      $or: [
        { scope: 'personal', user: userId },
        { scope: 'group', assignedTo: userId },
      ],
    }).select('title status completedAt dueDate deadline createdAt priority scope group'),
    DailyStat.find({ user: userId }).select('dateKey completedCount totalCount'),
  ]);

  const liveMap = new Map();

  function ensureLiveBucket(key) {
    if (!liveMap.has(key)) {
      liveMap.set(key, {
        completedIds: new Set(),
        scheduledIds: new Set(),
      });
    }
    return liveMap.get(key);
  }

  for (const task of tasks) {
    const idStr = String(task._id);

    // Completed date bucket
    if (task.status === 'completed' && task.completedAt) {
      const compKey = formatDateKey(task.completedAt, tz);
      if (compKey && compKey <= todayKey) {
        const b = ensureLiveBucket(compKey);
        b.completedIds.add(idStr);
        b.scheduledIds.add(idStr);
      }
    }

    // Scheduled / due date bucket (or createdAt if no due/deadline so unscheduled pending tasks are counted on creation day)
    const targetDate = task.dueDate || task.deadline || task.createdAt;
    if (targetDate) {
      const schedKey = formatDateKey(targetDate, tz);
      if (schedKey && schedKey <= todayKey) {
        const b = ensureLiveBucket(schedKey);
        b.scheduledIds.add(idStr);
        if (task.status === 'completed') {
          b.completedIds.add(idStr);
        }
      }
    }
  }

  const dayMap = new Map();
  for (const [key, b] of liveMap.entries()) {
    dayMap.set(key, {
      completedCount: b.completedIds.size,
      totalCount: b.scheduledIds.size,
    });
  }

  let archivedCompletedTotal = 0;
  for (const stat of archivedStats) {
    archivedCompletedTotal += stat.completedCount || 0;
    if (!stat.dateKey || stat.dateKey > todayKey) continue;
    const cur = dayMap.get(stat.dateKey) || { completedCount: 0, totalCount: 0 };
    cur.completedCount += stat.completedCount || 0;
    cur.totalCount += stat.totalCount || 0;
    dayMap.set(stat.dateKey, cur);
  }

  return { dayMap, todayKey, tz, tasks, archivedCompletedTotal };
}

/**
 * Computes current & longest streaks across all recorded calendar days up to today.
 */
function calculateStreaks(dayMap, todayKey) {
  const activeDates = [];
  for (const [key, bucket] of dayMap.entries()) {
    if (key <= todayKey && bucket.completedCount > 0) {
      activeDates.push(key);
    }
  }
  activeDates.sort();

  if (!activeDates.length) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const activeSet = new Set(activeDates);

  // Longest streak
  let longestStreak = 0;
  let running = 0;
  let prevKey = null;
  for (const key of activeDates) {
    if (prevKey && addDaysToDateKey(prevKey, 1) === key) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevKey = key;
  }

  // Current streak: active today, or active yesterday (grace before today ends)
  let currentStreak = 0;
  let cursor = null;
  if (activeSet.has(todayKey)) {
    cursor = todayKey;
  } else {
    const yesterdayKey = addDaysToDateKey(todayKey, -1);
    if (activeSet.has(yesterdayKey)) {
      cursor = yesterdayKey;
    }
  }

  while (cursor && activeSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  return { currentStreak, longestStreak };
}

/**
 * Returns GitHub-style yearly contribution grid (365/366 days) + streak metrics.
 */
async function getContributionHeatmap(userId, timezone = 'UTC', yearParam, monthParam) {
  const { dayMap, todayKey, tz } = await buildUserDailyStats(userId, timezone);
  const currentYear = Number(todayKey.slice(0, 4));
  const year = yearParam ? Number(yearParam) : currentYear;
  const month = monthParam ? Number(monthParam) : null;

  const yearKeys = getYearDateKeys(year);
  const days = [];

  let totalActiveDays = 0;
  let totalCompletedTasks = 0;
  let perfectDays = 0;
  let elapsedDaysInPeriod = 0;
  let completionPctSumOnActiveDays = 0;

  for (const dateKey of yearKeys) {
    const dayMonth = Number(dateKey.slice(5, 7));
    if (month && dayMonth !== month) {
      continue;
    }

    const isToday = dateKey === todayKey;
    const isFuture = dateKey > todayKey;
    const bucket = !isFuture ? dayMap.get(dateKey) : null;

    const completedCount = bucket ? bucket.completedCount : 0;
    const totalCount = bucket ? bucket.totalCount : 0;
    const completionPercentage =
      totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

    const level = isFuture ? 0 : getIntensityLevel(completionPercentage, completedCount);

    if (!isFuture) {
      elapsedDaysInPeriod += 1;
      if (completedCount > 0) {
        totalActiveDays += 1;
        totalCompletedTasks += completedCount;
        completionPctSumOnActiveDays += completionPercentage;
      }
      if (completedCount > 0 && completionPercentage === 100) {
        perfectDays += 1;
      }
    }

    days.push({
      date: dateKey,
      completedCount,
      totalCount,
      completionPercentage,
      level,
      isToday,
      isFuture,
    });
  }

  const { currentStreak, longestStreak } = calculateStreaks(dayMap, todayKey);

  // Consistency score combines ratio of active days and average completion rate
  const activeRatio = elapsedDaysInPeriod > 0 ? totalActiveDays / elapsedDaysInPeriod : 0;
  const avgActiveCompletion =
    totalActiveDays > 0 ? completionPctSumOnActiveDays / totalActiveDays / 100 : 0;
  const consistencyScore =
    totalActiveDays > 0
      ? Math.min(100, Math.round((activeRatio * 0.65 + avgActiveCompletion * 0.35) * 100))
      : 0;

  return {
    year,
    month,
    timezone: tz,
    todayKey,
    totalDaysInYear: yearKeys.length,
    days,
    metrics: {
      currentStreak,
      longestStreak,
      totalActiveDays,
      totalCompletedTasks,
      perfectDays,
      consistencyScore,
    },
  };
}

/**
 * Returns detailed tasks and activity logs for a single dateKey (YYYY-MM-DD).
 */
async function getDayActivityDetail(userId, dateKey, timezone = 'UTC') {
  const tz = safeTimezone(timezone);
  const todayKey = formatDateKey(new Date(), tz);
  const isFuture = dateKey > todayKey;

  const tasks = await Task.find({
    $or: [
      { scope: 'personal', user: userId },
      { scope: 'group', assignedTo: userId },
    ],
  })
    .populate('category', 'name color icon')
    .populate('group', 'name slug avatarColor')
    .sort({ priority: -1, createdAt: -1 });

  const completedTasks = [];
  const pendingTasks = [];
  const seenCompleted = new Set();
  const seenPending = new Set();

  if (!isFuture) {
    for (const task of tasks) {
      const idStr = String(task._id);
      const compKey = task.completedAt ? formatDateKey(task.completedAt, tz) : null;
      const schedDate = task.dueDate || task.deadline || task.createdAt;
      const schedKey = schedDate ? formatDateKey(schedDate, tz) : null;

      if (task.status === 'completed' && (compKey === dateKey || schedKey === dateKey)) {
        if (!seenCompleted.has(idStr)) {
          seenCompleted.add(idStr);
          completedTasks.push(task);
        }
      } else if (task.status !== 'completed' && schedKey === dateKey) {
        if (!seenPending.has(idStr)) {
          seenPending.add(idStr);
          pendingTasks.push(task);
        }
      }
    }
  }

  // Fetch recent activity logs and filter by exact calendar day in user's timezone
  const approxStart = new Date(`${dateKey}T00:00:00.000Z`);
  approxStart.setUTCDate(approxStart.getUTCDate() - 1);
  const approxEnd = new Date(`${dateKey}T23:59:59.999Z`);
  approxEnd.setUTCDate(approxEnd.getUTCDate() + 1);

  const [rawActivities, archivedDay] = await Promise.all([
    ActivityLog.find({
      user: userId,
      occurredAt: { $gte: approxStart, $lte: approxEnd },
    })
      .populate('task', 'title status')
      .populate('group', 'name')
      .sort({ occurredAt: -1 })
      .limit(100),
    DailyStat.findOne({ user: userId, dateKey }).select('completedCount totalCount'),
  ]);

  const activities = rawActivities.filter((a) => formatDateKey(a.occurredAt, tz) === dateKey);

  const archivedCompleted = !isFuture ? archivedDay?.completedCount || 0 : 0;
  const archivedTotal = !isFuture ? archivedDay?.totalCount || 0 : 0;
  const completedCount = completedTasks.length + archivedCompleted;
  const totalTasks = completedTasks.length + pendingTasks.length + archivedTotal;
  const completionPercentage =
    totalTasks > 0 ? Math.min(100, Math.round((completedCount / totalTasks) * 100)) : 0;

  return {
    date: dateKey,
    timezone: tz,
    isFuture,
    completedTasks,
    pendingTasks,
    totalTasks,
    completedCount,
    pendingCount: pendingTasks.length,
    completionPercentage,
    activities,
  };
}

/**
 * Returns complete personal dashboard summary including weekly chart & group activity.
 */
async function getPersonalDashboard(user) {
  const tz = safeTimezone(user.timezone);
  const todayKey = formatDateKey(new Date(), tz);
  const now = new Date();

  const personalTasks = await Task.find({
    scope: 'personal',
    user: user._id,
  })
    .populate('category', 'name color icon')
    .sort({ dueDate: 1, deadline: 1, createdAt: -1 });

  const totalTasks = personalTasks.length;
  const completedTasks = personalTasks.filter((t) => t.status === 'completed').length;
  const pendingTasks = personalTasks.filter((t) => t.status !== 'completed').length;

  const overdueTasks = personalTasks.filter((t) => {
    if (t.status === 'completed') return false;
    const due = t.deadline || t.dueDate;
    return due && new Date(due) < now && formatDateKey(due, tz) < todayKey;
  });

  const todaysTasks = personalTasks.filter((t) => {
    const dueKey = t.dueDate ? formatDateKey(t.dueDate, tz) : null;
    const deadlineKey = t.deadline ? formatDateKey(t.deadline, tz) : null;
    const compKey = t.completedAt ? formatDateKey(t.completedAt, tz) : null;
    return dueKey === todayKey || deadlineKey === todayKey || compKey === todayKey;
  });

  const upcomingDeadlines = personalTasks
    .filter((t) => {
      if (t.status === 'completed') return false;
      const due = t.deadline || t.dueDate;
      if (!due) return false;
      const key = formatDateKey(due, tz);
      return key >= todayKey && key <= addDaysToDateKey(todayKey, 7);
    })
    .slice(0, 8);

  const { dayMap, archivedCompletedTotal } = await buildUserDailyStats(user._id, tz);
  const { currentStreak, longestStreak } = calculateStreaks(dayMap, todayKey);

  const combinedCompletedTasks = completedTasks + archivedCompletedTotal;
  const combinedTotalTasks = pendingTasks + combinedCompletedTasks;

  const todayBucket = dayMap.get(todayKey);
  const todayCompletedCount = todayBucket ? todayBucket.completedCount : 0;
  const todayTotalCount = todayBucket ? todayBucket.totalCount : 0;
  const dailyCompletionPercentage =
    todayTotalCount > 0 ? Math.min(100, Math.round((todayCompletedCount / todayTotalCount) * 100)) : 0;

  // Weekly productivity chart (last 7 days including today)
  const weeklyChart = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDaysToDateKey(todayKey, -i);
    const bucket = dayMap.get(key);
    const completed = bucket ? bucket.completedCount : 0;
    const total = bucket ? bucket.totalCount : 0;
    const [y, m, d] = key.split('-').map(Number);
    const label = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
    weeklyChart.push({
      date: key,
      day: label,
      completed,
      pending: Math.max(0, total - completed),
      total,
      rate: total > 0 ? Math.round((completed / total) * 100) : 0,
    });
  }

  const recentActivity = await ActivityLog.find({ user: user._id })
    .populate('task', 'title status')
    .populate('group', 'name')
    .sort({ occurredAt: -1 })
    .limit(10);

  const memberships = await GroupMember.find({ user: user._id }).select('group');
  const groupIds = memberships.map((m) => m.group);
  const groupActivitySummary = groupIds.length
    ? await ActivityLog.find({ group: { $in: groupIds } })
        .populate('user', 'name username avatar')
        .populate('group', 'name avatarColor')
        .sort({ occurredAt: -1 })
        .limit(8)
    : [];

  return {
    stats: {
      totalTasks: combinedTotalTasks,
      completedTasks: combinedCompletedTasks,
      pendingTasks,
      overdueTasksCount: overdueTasks.length,
      todaysTasksCount: todaysTasks.length,
      todayCompletedCount,
      dailyGoal: user.dailyGoal || 5,
      dailyCompletionPercentage,
      currentStreak,
      longestStreak,
    },
    todaysTasks: todaysTasks.slice(0, 10),
    overdueTasks: overdueTasks.slice(0, 8),
    upcomingDeadlines,
    weeklyChart,
    recentActivity,
    groupActivitySummary,
  };
}

module.exports = {
  getIntensityLevel,
  getContributionHeatmap,
  getDayActivityDetail,
  getPersonalDashboard,
};
