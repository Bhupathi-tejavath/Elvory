const env = require('../config/env');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const NotificationPreference = require('../models/NotificationPreference');
const AppSetting = require('../models/AppSetting');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  hashToken,
  generateRandomToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  parseDurationMs,
  getRefreshCookieOptions,
} = require('../utils/tokens');
const {
  sendWelcomeEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
} = require('../services/emailService');
const { upsertChannelLog } = require('../services/notificationService');
const { logActivity } = require('../services/activityService');
const { deleteUserCascade } = require('../services/cleanupService');

async function issueAuthSession(user, req, res) {
  const accessToken = signAccessToken(user);
  const rawRefresh = signRefreshToken(user);
  const tokenHash = hashToken(rawRefresh);
  const expiresAt = new Date(Date.now() + parseDurationMs(env.jwt.refreshExpiresIn));

  await RefreshToken.create({
    user: user._id,
    tokenHash,
    expiresAt,
    userAgent: req.get('user-agent') || '',
    ipAddress: req.ip || '',
  });

  res.cookie('refreshToken', rawRefresh, getRefreshCookieOptions());

  return {
    accessToken,
    refreshToken: rawRefresh,
    user: user.toSafeJSON(),
  };
}

const register = asyncHandler(async (req, res) => {
  // Explicitly reject any attempt to register as admin
  if (req.body.role && req.body.role !== 'user') {
    throw new AppError('Public administrator registration is forbidden.', 403);
  }

  const settings = await AppSetting.findOne({ key: 'global' });
  if (settings && settings.allowPublicRegistration === false) {
    throw new AppError('New registrations are currently disabled by the administrator.', 403);
  }

  const { name, username, email, password, timezone } = req.body;

  const existing = await User.findOne({
    $or: [{ email }, { username }],
  }).select('email username');

  if (existing) {
    throw new AppError(
      existing.email === email ? 'Email is already registered' : 'Username is already taken',
      409
    );
  }

  const rawVerifyToken = generateRandomToken(24);
  const user = await User.create({
    name,
    username,
    email,
    password,
    role: 'user', // strictly enforce user role
    timezone: timezone || 'UTC',
    isEmailVerified: false,
    emailVerificationTokenHash: hashToken(rawVerifyToken),
    emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  await NotificationPreference.create({
    user: user._id,
    timezone: user.timezone,
  });

  const [welcomeResult, emailResult] = await Promise.all([
    sendWelcomeEmail(user),
    sendVerificationEmail(user, rawVerifyToken),
  ]);

  await Promise.all([
    upsertChannelLog({
      userId: user._id,
      channel: 'email',
      eventType: 'welcome_email',
      recipient: user.email,
      status: welcomeResult.status,
      providerMessageId: welcomeResult.providerMessageId,
      errorMessage: welcomeResult.reason || '',
    }),
    upsertChannelLog({
      userId: user._id,
      channel: 'email',
      eventType: 'email_verification',
      recipient: user.email,
      status: emailResult.status,
      providerMessageId: emailResult.providerMessageId,
      errorMessage: emailResult.reason || '',
    }),
  ]);

  await logActivity({
    user: user._id,
    action: 'user_registered',
    description: `${user.name} created an Elvory account`,
  });

  const session = await issueAuthSession(user, req, res);

  res.status(201).json({
    success: true,
    message: 'Registration successful. Please verify your email address.',
    ...session,
    ...(env.nodeEnv === 'development' && emailResult.skipped ? { devVerificationToken: rawVerifyToken } : {}),
  });
});

const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const normalized = identifier.toLowerCase();

  const user = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select('+password');

  if (!user || !(await user.comparePassword(password))) {
    throw new AppError('Invalid credentials.', 401);
  }

  if (user.status === 'suspended') {
    throw new AppError('Your account has been suspended by the administrator.', 403);
  }

  const settings = await AppSetting.findOne({ key: 'global' });
  if (settings?.requireEmailVerification && !user.isEmailVerified && user.role !== 'admin') {
    throw new AppError('Please verify your email address before logging in.', 403);
  }

  user.lastActiveAt = new Date();
  await user.save({ validateBeforeSave: false });

  await logActivity({
    user: user._id,
    action: 'user_login',
    description: `${user.name} signed in`,
  });

  const session = await issueAuthSession(user, req, res);

  res.json({
    success: true,
    message: 'Logged in successfully',
    ...session,
  });
});

const refresh = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!incomingToken) {
    throw new AppError('Refresh token is missing.', 401);
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(incomingToken);
  } catch {
    throw new AppError('Invalid or expired refresh token.', 401);
  }

  const incomingHash = hashToken(incomingToken);
  const storedToken = await RefreshToken.findOne({ tokenHash: incomingHash });

  if (!storedToken) {
    throw new AppError('Refresh token not recognized.', 401);
  }

  if (storedToken.revokedAt) {
    // Possible token reuse detected: revoke all active refresh tokens for this user
    await RefreshToken.updateMany(
      { user: storedToken.user, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Refresh token has been revoked. Please log in again.', 401);
  }

  if (storedToken.expiresAt < new Date()) {
    throw new AppError('Refresh token has expired.', 401);
  }

  const user = await User.findById(decoded.sub);
  if (!user || user.status === 'suspended') {
    throw new AppError('Account unavailable.', 403);
  }

  const newRawRefresh = signRefreshToken(user);
  const newHash = hashToken(newRawRefresh);
  const expiresAt = new Date(Date.now() + parseDurationMs(env.jwt.refreshExpiresIn));

  storedToken.revokedAt = new Date();
  storedToken.replacedByTokenHash = newHash;
  await storedToken.save();

  await RefreshToken.create({
    user: user._id,
    tokenHash: newHash,
    expiresAt,
    userAgent: req.get('user-agent') || '',
    ipAddress: req.ip || '',
  });

  res.cookie('refreshToken', newRawRefresh, getRefreshCookieOptions());

  res.json({
    success: true,
    accessToken: signAccessToken(user),
    refreshToken: newRawRefresh,
    user: user.toSafeJSON(),
  });
});

const logout = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.refreshToken || req.body?.refreshToken;
  if (incomingToken) {
    await RefreshToken.updateOne(
      { tokenHash: hashToken(incomingToken), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  const { maxAge: _maxAge, ...clearCookieOptions } = getRefreshCookieOptions();
  res.clearCookie('refreshToken', clearCookieOptions);
  res.json({ success: true, message: 'Logged out successfully' });
});

const verifyEmail = asyncHandler(async (req, res) => {
  const token = req.body?.token || req.query?.token;
  if (!token) {
    throw new AppError('Verification token is required.', 400);
  }

  const user = await User.findOne({
    emailVerificationTokenHash: hashToken(token),
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationTokenHash +emailVerificationExpires');

  if (!user) {
    throw new AppError('Invalid or expired verification token.', 400);
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpires = undefined;
  await user.save({ validateBeforeSave: false });

  res.json({
    success: true,
    message: 'Email verified successfully.',
    user: user.toSafeJSON(),
  });
});

const resendVerification = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (user.isEmailVerified) {
    return res.json({ success: true, message: 'Email is already verified.' });
  }

  const rawVerifyToken = generateRandomToken(24);
  user.emailVerificationTokenHash = hashToken(rawVerifyToken);
  user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save({ validateBeforeSave: false });

  const emailResult = await sendVerificationEmail(user, rawVerifyToken);
  await upsertChannelLog({
    userId: user._id,
    channel: 'email',
    eventType: 'email_verification',
    recipient: user.email,
    status: emailResult.status,
    providerMessageId: emailResult.providerMessageId,
    errorMessage: emailResult.reason || '',
  });

  if (emailResult.status === 'failed') {
    throw new AppError(`Failed to send verification email: ${emailResult.reason}`, 502);
  }

  res.json({
    success: true,
    message: emailResult.skipped
      ? 'Email provider not configured on server.'
      : 'Verification link sent.',
    emailStatus: emailResult.status,
    ...(env.nodeEnv === 'development' && emailResult.skipped ? { devVerificationToken: rawVerifyToken } : {}),
  });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (!user) {
    // Always return generic success to prevent user enumeration
    return res.json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
    });
  }

  const rawResetToken = generateRandomToken(24);
  user.passwordResetTokenHash = hashToken(rawResetToken);
  user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
  await user.save({ validateBeforeSave: false });

  const emailResult = await sendPasswordResetEmail(user, rawResetToken);
  await upsertChannelLog({
    userId: user._id,
    channel: 'email',
    eventType: 'password_reset',
    recipient: user.email,
    status: emailResult.status,
    providerMessageId: emailResult.providerMessageId,
    errorMessage: emailResult.reason || '',
  });

  res.json({
    success: true,
    message: 'If an account with that email exists, a password reset link has been sent.',
    ...(env.nodeEnv === 'development' && emailResult.skipped ? { devResetToken: rawResetToken } : {}),
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const user = await User.findOne({
    passwordResetTokenHash: hashToken(token),
    passwordResetExpires: { $gt: new Date() },
  }).select('+password +passwordResetTokenHash +passwordResetExpires');

  if (!user) {
    throw new AppError('Invalid or expired password reset token.', 400);
  }

  user.password = password;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  await RefreshToken.updateMany(
    { user: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  res.json({
    success: true,
    message: 'Password reset successful. You may now log in with your new password.',
  });
});

const getPlatformStatus = asyncHandler(async (_req, res) => {
  const settings = await AppSetting.findOne({ key: 'global' }).select(
    'allowPublicRegistration requireEmailVerification maintenanceMode announcementBanner'
  );
  res.json({
    success: true,
    platform: {
      allowPublicRegistration: settings?.allowPublicRegistration ?? true,
      requireEmailVerification: settings?.requireEmailVerification ?? false,
      maintenanceMode: settings?.maintenanceMode ?? false,
      announcementBanner: settings?.announcementBanner || '',
    },
  });
});

const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: req.user.toSafeJSON(),
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  // Never allow role escalation
  if (Object.prototype.hasOwnProperty.call(req.body, 'role')) {
    throw new AppError('Modifying user role is prohibited.', 403);
  }

  const allowedFields = ['name', 'username', 'bio', 'avatar', 'timezone', 'dailyGoal'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  if (updates.username && updates.username !== req.user.username) {
    const taken = await User.findOne({ username: updates.username, _id: { $ne: req.user._id } });
    if (taken) throw new AppError('Username is already taken.', 409);
  }

  const updatedUser = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });

  if (updates.timezone) {
    await NotificationPreference.updateOne(
      { user: req.user._id },
      { $set: { timezone: updates.timezone } }
    );
  }

  res.json({
    success: true,
    message: 'Profile updated successfully',
    user: updatedUser.toSafeJSON(),
  });
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password');

  if (!(await user.comparePassword(currentPassword))) {
    throw new AppError('Current password is incorrect.', 400);
  }

  user.password = newPassword;
  await user.save();

  await RefreshToken.updateMany(
    { user: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  res.json({
    success: true,
    message: 'Password changed successfully. Please sign in again on other devices.',
  });
});

const deleteMyAccount = asyncHandler(async (req, res) => {
  if (req.user.role === 'admin') {
    throw new AppError('Administrator account cannot be self-deleted.', 403);
  }
  await deleteUserCascade(req.user._id);
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true, message: 'Account and all associated data deleted from database.' });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  getPlatformStatus,
  getMe,
  updateProfile,
  changePassword,
  deleteMyAccount,
};
