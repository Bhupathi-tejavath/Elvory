const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resetTransporter() {
  transporter = null;
}

function isSmtpConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!isSmtpConfigured()) {
    return null;
  }
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: {
      user: env.smtp.user,
      pass: env.smtp.pass,
    },
  });
  return transporter;
}

function wrapEmailLayout(title, bodyHtml) {
  return `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#0A0A0C;color:#F3F0ED;">
      <div style="background:#141518;border:1px solid #2E3037;border-radius:16px;padding:28px;">
        <div style="margin-bottom:20px;">
          <span style="display:inline-block;background:#D97D48;color:#0E0E10;font-weight:700;padding:6px 12px;border-radius:8px;font-size:14px;">Elvory</span>
        </div>
        <h2 style="margin:0 0 12px;font-size:20px;color:#F3F0ED;">${escapeHtml(title)}</h2>
        <div style="font-size:15px;line-height:1.6;color:#D1D3D8;">${bodyHtml}</div>
        <hr style="border:none;border-top:1px solid #2E3037;margin:24px 0 16px;" />
        <p style="font-size:12px;color:#9C9EA6;margin:0;">You are receiving this email from Elvory — Quiet clarity. Steady momentum. Manage your preferences anytime in Notification Settings.</p>
      </div>
    </div>
  `;
}

/**
 * Sends an email via Nodemailer (Gmail SMTP in production).
 * Reports 'sent' when SMTP accepts the message; never fabricates delivery when unconfigured.
 */
async function sendEmail({ to, subject, html, text }) {
  const mailer = getTransporter();
  if (!mailer) {
    if (env.nodeEnv === 'development') {
      console.info(`[EmailService:Skipped] SMTP not configured | To=${to} | Subject="${subject}"`);
    }
    return {
      delivered: false,
      status: 'skipped',
      skipped: true,
      providerMessageId: '',
      reason: 'Gmail SMTP credentials not configured',
    };
  }

  try {
    const info = await mailer.sendMail({
      from: env.smtp.from,
      to,
      subject,
      text: text || html.replace(/<[^>]+>/g, ''),
      html,
    });

    return {
      delivered: true,
      status: 'sent',
      skipped: false,
      providerMessageId: info.messageId || '',
      reason: '',
    };
  } catch (err) {
    return {
      delivered: false,
      status: 'failed',
      skipped: false,
      providerMessageId: '',
      reason: err.message,
    };
  }
}

async function sendWelcomeEmail(user) {
  const safeName = escapeHtml(user.name);
  const safeUsername = escapeHtml(user.username);
  return sendEmail({
    to: user.email,
    subject: 'Welcome to Elvory!',
    html: wrapEmailLayout(
      `Welcome aboard, ${user.name}!`,
      `<p>Your Elvory workspace (<strong>@${safeUsername}</strong>) is ready, ${safeName}.</p>
       <p>Start organizing your daily tasks, building your 365-day consistency streak, and collaborating in real-time group boards.</p>
       <p style="margin-top:20px;">
         <a href="${env.clientUrl}/dashboard" style="background:#D97D48;color:#0E0E10;padding:10px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">Open Dashboard</a>
       </p>`
    ),
  });
}

async function sendVerificationEmail(user, rawToken) {
  const verifyUrl = `${env.clientUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const safeName = escapeHtml(user.name);
  return sendEmail({
    to: user.email,
    subject: 'Verify your Elvory email address',
    html: wrapEmailLayout(
      'Verify your email address',
      `<p>Hi ${safeName},</p>
       <p>Please verify your email address to secure your Elvory account and enable email alerts. This link expires in 24 hours.</p>
       <p style="margin-top:20px;">
         <a href="${verifyUrl}" style="background:#D97D48;color:#0E0E10;padding:10px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">Verify Email</a>
       </p>
       <p style="margin-top:16px;font-size:12px;color:#777B71;">Or paste this URL: ${escapeHtml(verifyUrl)}</p>`
    ),
  });
}

async function sendPasswordResetEmail(user, rawToken) {
  const resetUrl = `${env.clientUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const safeName = escapeHtml(user.name);
  return sendEmail({
    to: user.email,
    subject: 'Reset your Elvory password',
    html: wrapEmailLayout(
      'Password Reset Request',
      `<p>Hi ${safeName},</p>
       <p>We received a request to reset your Elvory password. Click the button below within 30 minutes to choose a new password:</p>
       <p style="margin-top:20px;">
         <a href="${resetUrl}" style="background:#D97D48;color:#0E0E10;padding:10px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">Reset Password</a>
       </p>
       <p style="margin-top:16px;font-size:12px;color:#777B71;">If you did not request this, you can safely ignore this email.</p>`
    ),
  });
}

async function sendGroupInvitationEmail({ to, inviterName, groupName, role }) {
  const safeInviter = escapeHtml(inviterName);
  const safeGroup = escapeHtml(groupName);
  const safeRole = escapeHtml(role);
  return sendEmail({
    to,
    subject: `[Elvory] Invitation to join "${groupName}"`,
    html: wrapEmailLayout(
      'Group Workspace Invitation',
      `<p><strong>${safeInviter}</strong> invited you to collaborate in <strong>${safeGroup}</strong> as a <strong>${safeRole}</strong>.</p>
       <p style="margin-top:20px;">
         <a href="${env.clientUrl}/groups" style="background:#D97D48;color:#0E0E10;padding:10px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">View Invitation</a>
       </p>`
    ),
  });
}

module.exports = {
  isSmtpConfigured,
  resetTransporter,
  escapeHtml,
  sendEmail,
  sendWelcomeEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendGroupInvitationEmail,
  wrapEmailLayout,
};
