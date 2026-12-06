const express = require('express');
const categoryController = require('../controllers/categoryController');
const { authenticate } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { createCategorySchema } = require('../validators/taskValidators');

const router = express.Router();

router.use(authenticate);

router.get('/', categoryController.listCategories);
router.post('/', validate(createCategorySchema), categoryController.createCategory);
router.delete('/:id', categoryController.deleteCategory);

module.exports = router;
