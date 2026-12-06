const { z } = require('zod');
const { isValidTimezone } = require('../utils/dateUtils');

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(80),
  description: z.string().trim().max(500).optional().default(''),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .default('#B85526'),
  visibility: z.enum(['private', 'invite_only']).optional().default('private'),
});

const updateGroupSchema = createGroupSchema.partial().extend({
  settings: z
    .object({
      allowMemberInvite: z.boolean().optional(),
      allowMemberTaskDelete: z.boolean().optional(),
    })
    .optional(),
});

const inviteMemberSchema = z.object({
  identifier: z.string().trim().min(2, 'Email or username is required'),
  role: z.enum(['admin', 'member']).optional().default('member'),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
});

const updateNotificationPrefSchema = z.object({
  channels: z
    .object({
      inApp: z.boolean().optional(),
      email: z.boolean().optional(),
      push: z.boolean().optional(),
    })
    .optional(),
  events: z
    .object({
      task_deadline_approaching: z.boolean().optional(),
      task_due_now: z.boolean().optional(),
      task_overdue: z.boolean().optional(),
      task_assigned: z.boolean().optional(),
      task_completed: z.boolean().optional(),
      group_invitation: z.boolean().optional(),
      task_comment: z.boolean().optional(),
      task_updated: z.boolean().optional(),
      daily_reminder: z.boolean().optional(),
      weekly_summary: z.boolean().optional(),
      test_notification: z.boolean().optional(),
    })
    .optional(),
  consent: z
    .object({
      pushOptIn: z.boolean().optional(),
    })
    .optional(),
  reminderTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Reminder time must be HH:mm')
    .optional(),
  deadlineLeadMinutes: z.coerce.number().int().min(5).max(1440).optional(),
  weeklySummaryDay: z.coerce.number().int().min(0).max(6).optional(),
  timezone: z
    .string()
    .refine((tz) => isValidTimezone(tz), 'Invalid timezone')
    .optional(),
});

const createReportSchema = z.object({
  targetType: z.enum(['task', 'comment', 'group', 'user']),
  targetId: z.string().min(10),
  reason: z.string().trim().min(5, 'Please explain the reason').max(500),
});

const registerDeviceSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.:-]{20,4096}$/, 'Valid FCM device token is required'),
  platform: z.enum(['web', 'android', 'ios']).default('web'),
  deviceName: z.string().trim().max(120).optional().default('Browser'),
});

const unregisterByTokenSchema = z.object({
  token: z.string().trim().min(20, 'Valid FCM device token is required').max(4096),
});

const testNotificationSchema = z.object({
  channels: z
    .array(z.enum(['in_app', 'email', 'push']))
    .min(1, 'Select at least one channel')
    .optional(),
  title: z.string().trim().min(1).max(120).optional(),
  message: z.string().trim().min(1).max(500).optional(),
});

module.exports = {
  createGroupSchema,
  updateGroupSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  createCommentSchema,
  updateNotificationPrefSchema,
  createReportSchema,
  registerDeviceSchema,
  unregisterByTokenSchema,
  testNotificationSchema,
};
