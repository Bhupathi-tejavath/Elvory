const mongoose = require('mongoose');

const appSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    allowPublicRegistration: {
      type: Boolean,
      default: true,
    },
    requireEmailVerification: {
      type: Boolean,
      default: false,
    },
    maxAttachmentSizeMb: {
      type: Number,
      min: 1,
      max: 25,
      default: 5,
    },
    maxGroupsPerUser: {
      type: Number,
      min: 1,
      max: 100,
      default: 20,
    },
    maintenanceMode: {
      type: Boolean,
      default: false,
    },
    announcementBanner: {
      type: String,
      default: '',
      maxlength: 300,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AppSetting', appSettingSchema);
