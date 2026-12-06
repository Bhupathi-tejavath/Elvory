const express = require('express');
const taskController = require('../controllers/taskController');
const { authenticate } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const upload = require('../middleware/uploadMiddleware');
const {
  createTaskSchema,
  updateTaskSchema,
  createSubtaskSchema,
  updateSubtaskSchema,
} = require('../validators/taskValidators');

const router = express.Router();

router.use(authenticate);

router.get('/', taskController.listTasks);
router.post('/', validate(createTaskSchema), taskController.createTask);
router.get('/:id', taskController.getTask);
router.patch('/:id', validate(updateTaskSchema), taskController.updateTask);
router.patch('/:id/toggle', taskController.toggleTaskCompletion);
router.delete('/:id', taskController.deleteTask);

router.post('/:id/subtasks', validate(createSubtaskSchema), taskController.addSubtask);
router.patch('/:id/subtasks/:subtaskId', validate(updateSubtaskSchema), taskController.updateSubtask);
router.delete('/:id/subtasks/:subtaskId', taskController.deleteSubtask);

router.post('/:id/attachments', upload.array('files', 5), taskController.uploadTaskAttachment);

module.exports = router;
