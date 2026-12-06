const Category = require('../models/Category');
const Task = require('../models/Task');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { slugify } = require('../utils/sanitize');

const listCategories = asyncHandler(async (req, res) => {
  const categories = await Category.find({
    isActive: true,
    $or: [{ isGlobal: true }, { user: req.user._id }],
  }).sort({ isGlobal: -1, name: 1 });

  res.json({ success: true, categories });
});

const createCategory = asyncHandler(async (req, res) => {
  const { name, color, icon } = req.body;
  const slug = slugify(name);
  if (!slug) throw new AppError('Invalid category name.', 400);

  const exists = await Category.findOne({
    slug,
    $or: [{ isGlobal: true }, { user: req.user._id }],
  });
  if (exists) throw new AppError('Category already exists.', 409);

  const category = await Category.create({
    name,
    slug,
    color,
    icon,
    isGlobal: false,
    user: req.user._id,
  });

  res.status(201).json({ success: true, category });
});

const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw new AppError('Category not found.', 404);

  if (category.isGlobal || String(category.user) !== String(req.user._id)) {
    throw new AppError('You can only delete your own custom categories.', 403);
  }

  await Promise.all([
    category.deleteOne(),
    Task.updateMany({ category: category._id }, { $set: { category: null, categoryName: '' } }),
  ]);
  res.json({ success: true, message: 'Category deleted.' });
});

module.exports = {
  listCategories,
  createCategory,
  deleteCategory,
};
