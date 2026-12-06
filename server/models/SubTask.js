const mongoose = require('mongoose');

const subTaskSchema = new mongoose.Schema(
  {
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Subtask title is required'],
      trim: true,
      maxlength: [160, 'Subtask title cannot exceed 160 characters'],
    },
    isCompleted: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    order: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

subTaskSchema.index({ task: 1, order: 1, createdAt: 1 });

module.exports = mongoose.model('SubTask', subTaskSchema);
