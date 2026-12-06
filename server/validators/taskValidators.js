const { z } = require('zod');

const recurrenceSchema = z
  .object({
    frequency: z.enum(['daily', 'weekly', 'monthly', 'custom']).default('daily'),
    interval: z.coerce.number().int().min(1).max(365).default(1),
    daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).optional().default([]),
    endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).nullable().optional(),
  })
  .nullable()
  .optional();

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(180),
  description: z.string().trim().max(5000).optional().default(''),
  scope: z.enum(['personal', 'group']).optional().default('personal'),
  group: z.string().nullable().optional(),
  assignedTo: z.array(z.string()).optional().default([]),
  category: z.string().nullable().optional(),
  categoryName: z.string().trim().max(40).optional().default('General'),
  tags: z.array(z.string().trim().max(30)).max(15).optional().default([]),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional().default('medium'),
  status: z.enum(['todo', 'in_progress', 'completed']).optional().default('todo'),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  isRecurring: z.boolean().optional().default(false),
  recurrence: recurrenceSchema,
  subtasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        isCompleted: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
});

const updateTaskSchema = createTaskSchema.partial();

const createSubtaskSchema = z.object({
  title: z.string().trim().min(1, 'Subtask title is required').max(160),
  isCompleted: z.boolean().optional().default(false),
});

const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  isCompleted: z.boolean().optional(),
  order: z.coerce.number().int().min(0).optional(),
});

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(40),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex value like #8E245E')
    .optional()
    .default('#8E245E'),
  icon: z.string().trim().max(30).optional().default('folder'),
});

module.exports = {
  createTaskSchema,
  updateTaskSchema,
  createSubtaskSchema,
  updateSubtaskSchema,
  createCategorySchema,
};
