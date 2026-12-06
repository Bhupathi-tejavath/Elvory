const Task = require('../models/Task');
const SubTask = require('../models/SubTask');

/**
 * Recalculates subtaskCount, completedSubtaskCount, and completionPercentage on a Task.
 */
async function syncTaskSubtaskProgress(taskId) {
  const subtasks = await SubTask.find({ task: taskId }).sort({ order: 1, createdAt: 1 });
  const task = await Task.findById(taskId);
  if (!task) return null;

  const subtaskCount = subtasks.length;
  const completedSubtaskCount = subtasks.filter((s) => s.isCompleted).length;

  let completionPercentage = task.status === 'completed' ? 100 : 0;
  if (subtaskCount > 0) {
    completionPercentage = Math.round((completedSubtaskCount / subtaskCount) * 100);
    if (task.status === 'completed') {
      completionPercentage = 100;
    }
  }

  task.subtaskCount = subtaskCount;
  task.completedSubtaskCount = completedSubtaskCount;
  task.completionPercentage = completionPercentage;
  await task.save();

  return { task, subtasks };
}

/**
 * Computes the next occurrence date for a recurring task.
 */
function computeNextOccurrenceDate(baseDate, recurrence) {
  if (!recurrence) return null;
  const base = baseDate ? new Date(baseDate) : new Date();
  const interval = Math.max(1, Number(recurrence.interval) || 1);
  const next = new Date(base);

  switch (recurrence.frequency) {
    case 'daily':
      next.setUTCDate(next.getUTCDate() + interval);
      break;
    case 'weekly':
      next.setUTCDate(next.getUTCDate() + interval * 7);
      break;
    case 'monthly':
      next.setUTCMonth(next.getUTCMonth() + interval);
      break;
    case 'custom':
    default:
      next.setUTCDate(next.getUTCDate() + interval);
      break;
  }

  if (recurrence.endDate && next > new Date(recurrence.endDate)) {
    return null;
  }

  return next;
}

/**
 * Spawns the next recurring task occurrence when a recurring task is completed.
 */
async function spawnNextRecurringTask(completedTask) {
  if (!completedTask.isRecurring || !completedTask.recurrence) return null;

  const nextDue = computeNextOccurrenceDate(
    completedTask.dueDate || completedTask.deadline || new Date(),
    completedTask.recurrence
  );
  if (!nextDue) return null;

  const nextDeadline = completedTask.deadline
    ? computeNextOccurrenceDate(completedTask.deadline, completedTask.recurrence)
    : null;

  // Avoid creating duplicate next occurrence if already spawned
  const existingNext = await Task.findOne({
    parentRecurringTask: completedTask.parentRecurringTask || completedTask._id,
    dueDate: nextDue,
    status: { $ne: 'completed' },
  }).select('_id');
  if (existingNext) return null;

  const nextTask = await Task.create({
    title: completedTask.title,
    description: completedTask.description,
    scope: completedTask.scope,
    user: completedTask.user,
    group: completedTask.group,
    assignedTo: completedTask.assignedTo,
    category: completedTask.category,
    categoryName: completedTask.categoryName,
    tags: completedTask.tags,
    priority: completedTask.priority,
    status: 'todo',
    startDate: nextDue,
    dueDate: nextDue,
    deadline: nextDeadline,
    isRecurring: true,
    recurrence: completedTask.recurrence,
    parentRecurringTask: completedTask.parentRecurringTask || completedTask._id,
    completionPercentage: 0,
  });

  // Clone subtasks unchecked
  const templateSubtasks = await SubTask.find({ task: completedTask._id }).sort({ order: 1 });
  if (templateSubtasks.length) {
    await SubTask.insertMany(
      templateSubtasks.map((st, idx) => ({
        task: nextTask._id,
        title: st.title,
        isCompleted: false,
        order: idx,
        createdBy: completedTask.user,
      }))
    );
    await syncTaskSubtaskProgress(nextTask._id);
  }

  return nextTask;
}

module.exports = {
  syncTaskSubtaskProgress,
  computeNextOccurrenceDate,
  spawnNextRecurringTask,
};
