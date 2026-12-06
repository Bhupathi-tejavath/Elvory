const express = require('express');
const groupController = require('../controllers/groupController');
const { authenticate, requireGroupMember } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const {
  createGroupSchema,
  updateGroupSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  createCommentSchema,
} = require('../validators/groupAndNotificationValidators');

const router = express.Router();

router.use(authenticate);

// User's invitations
router.get('/invitations/me', groupController.listMyInvitations);
router.post('/invitations/:invitationId/respond', groupController.respondToInvitation);

// Group CRUD
router.get('/', groupController.listMyGroups);
router.post('/', validate(createGroupSchema), groupController.createGroup);
router.get('/:id', requireGroupMember(), groupController.getGroupDetail);
router.patch('/:id', requireGroupMember(['owner', 'admin']), validate(updateGroupSchema), groupController.updateGroup);
router.delete('/:id', requireGroupMember(['owner']), groupController.deleteGroup);

// Members & Invitations
router.post('/:id/invite', requireGroupMember(), validate(inviteMemberSchema), groupController.inviteMember);
router.patch(
  '/:id/members/:userId',
  requireGroupMember(['owner']),
  validate(updateMemberRoleSchema),
  groupController.updateMemberRole
);
router.delete('/:id/members/:userId', requireGroupMember(), groupController.removeMember);

// Task Comments
router.post('/tasks/:taskId/comments', validate(createCommentSchema), groupController.addTaskComment);
router.delete('/comments/:commentId', groupController.deleteTaskComment);

module.exports = router;
