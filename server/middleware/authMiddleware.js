const User = require('../models/User');
const GroupMember = require('../models/GroupMember');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/tokens');

/**
 * Verifies Bearer JWT access token and loads the active user.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    throw new AppError('Authentication required. Please log in.', 401);
  }

  const decoded = verifyAccessToken(token);
  const user = await User.findById(decoded.sub);

  if (!user) {
    throw new AppError('User account no longer exists.', 401);
  }

  if (user.status === 'suspended') {
    throw new AppError('Your account has been suspended. Please contact the administrator.', 403);
  }

  req.user = user;
  next();
});

/**
 * Role-based access control middleware.
 */
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }
  if (!roles.includes(req.user.role)) {
    return next(new AppError('Forbidden: insufficient permissions.', 403));
  }
  return next();
};

/**
 * Ensures the authenticated user belongs to the target group and optionally holds one of the allowed group roles.
 */
const requireGroupMember = (allowedRoles = ['owner', 'admin', 'member']) =>
  asyncHandler(async (req, _res, next) => {
    const groupId = req.params.groupId || req.params.id || req.body.group;
    if (!groupId) {
      throw new AppError('Group identifier is required.', 400);
    }

    const membership = await GroupMember.findOne({
      group: groupId,
      user: req.user._id,
    });

    if (!membership) {
      throw new AppError('Forbidden: you are not a member of this group.', 403);
    }

    if (!allowedRoles.includes(membership.role)) {
      throw new AppError('Forbidden: your group role does not allow this action.', 403);
    }

    req.groupMembership = membership;
    next();
  });

module.exports = {
  authenticate,
  requireRole,
  requireGroupMember,
};
