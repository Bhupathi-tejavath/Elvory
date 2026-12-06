const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const {
  getContributionHeatmap,
  getDayActivityDetail,
  getPersonalDashboard,
} = require('../services/analyticsService');

const dashboard = asyncHandler(async (req, res) => {
  const data = await getPersonalDashboard(req.user);
  res.json({ success: true, ...data });
});

const heatmap = asyncHandler(async (req, res) => {
  const { year, month, timezone } = req.query;
  const tz = timezone || req.user.timezone || 'UTC';
  const data = await getContributionHeatmap(req.user._id, tz, year, month);
  res.json({ success: true, ...data });
});

const dayDetail = asyncHandler(async (req, res) => {
  const { dateKey } = req.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new AppError('Date must be in YYYY-MM-DD format.', 400);
  }
  const tz = req.query.timezone || req.user.timezone || 'UTC';
  const data = await getDayActivityDetail(req.user._id, dateKey, tz);
  res.json({ success: true, ...data });
});

module.exports = {
  dashboard,
  heatmap,
  dayDetail,
};
