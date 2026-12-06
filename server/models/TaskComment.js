const mongoose = require('mongoose');

const taskCommentSchema = new mongoose.Schema(
  {
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
      index: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
      index: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      maxlength: [2000, 'Comment cannot exceed 2000 characters'],
    },
    attachments: {
      type: [
        {
          filename: String,
          originalName: String,
          mimeType: String,
          size: Number,
          url: String,
        },
      ],
      default: [],
    },
    editedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

taskCommentSchema.index({ task: 1, createdAt: 1 });

module.exports = mongoose.model('TaskComment', taskCommentSchema);
