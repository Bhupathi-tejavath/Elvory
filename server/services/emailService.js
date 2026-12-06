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

function normalizeSmtpPassword(host, rawPass) {
  let pass = String(rawPass ?? '').trim();
  if (
    (pass.startsWith('"') && pass.endsWith('"')) ||
    (pass.startsWith("'") && pass.endsWith("'"))
  ) {
    pass = pass.slice(1, -1).trim();
  }
  const isGmail = /gmail\.com$/i.test(String(host || '').trim());
  if (isGmail && /^[a-zA-Z0-9]{4}(?:\s+[a-zA-Z0-9]{4}){3}$/.test(pass)) {
    pass = pass.replace(/\s+/g, '');
  }
  return pass;
}

function isSmtpCredentialsConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function isHttpEmailConfigured() {
  return Boolean(env.emailApi?.resendApiKey || env.emailApi?.brevoApiKey);
}

function isSmtpConfigured() {
  return isSmtpCredentialsConfigured() || isHttpEmailConfigured();
}

function createSmtpTransporter({ host, port, secure, user, pass }) {
  return nodemailer.createTransport({
    host,
    port,
    secure,
    family: 4, // Prefer IPv4 to avoid ENETUNREACH on cloud hosts without IPv6 routing
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user,
      pass: normalizeSmtpPassword(host, pass),
    },
  });
}

function getTransporter() {
  if (transporter) return transporter;
  if (!isSmtpCredentialsConfigured()) {
    return null;
  }
  transporter = createSmtpTransporter({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    user: env.smtp.user,
    pass: env.smtp.pass,
  });
  return transporter;
}

function isNetworkOrTimeoutError(err) {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '');
  return (
    ['ETIMEDOUT', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET', 'ESOCKET'].includes(code) ||
    /timeout|greeting never received|socket close/i.test(msg)
  );
}

function parseFromHeader(fromHeader) {
  let raw = String(fromHeader || '').trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim();
  }
  const match = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match) {
    return { name: (match[1] || 'Elvory').trim(), email: match[2].trim() };
  }
  return { name: 'Elvory', email: raw || 'noreply@elvory.app' };
}

async function sendViaBrevo({ to, subject, html, text }) {
  const sender = parseFromHeader(env.smtp.from);
  const recipients = (Array.isArray(to) ? to : [to]).map((email) => ({ email }));
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      accept: 'application/json',
      'api-key': env.emailApi.brevoApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: recipients,
      subject,
      htmlContent: html,
      textContent: text || html.replace(/<[^>]+>/g, ''),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data.code ? `${data.code}: ` : '';
    throw new Error(`${code}${data.message || `Brevo HTTP ${res.status}`}`);
  }
  return {
    delivered: true,
    status: 'sent',
    skipped: false,
    providerMessageId: data.messageId || '',
    reason: '',
  };
}

async function sendViaResend({ to, subject, html, text }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env.emailApi.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.smtp.from,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text: text || html.replace(/<[^>]+>/g, ''),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend HTTP ${res.status}`);
  }
  return {
    delivered: true,
    status: 'sent',
    skipped: false,
    providerMessageId: data.id || '',
    reason: '',
  };
}

async function sendViaHttpApi(payload) {
  const mode = env.emailApi?.provider || 'auto';
  if (mode === 'brevo' && env.emailApi?.brevoApiKey) {
    return sendViaBrevo(payload);
  }
  if (mode === 'resend' && env.emailApi?.resendApiKey) {
    return sendViaResend(payload);
  }
  if (env.emailApi?.brevoApiKey) {
    return sendViaBrevo(payload);
  }
  if (env.emailApi?.resendApiKey) {
    return sendViaResend(payload);
  }
  return null;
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
 * Sends an email via Brevo/Resend HTTPS API (preferred in cloud deployments when configured,
 * avoiding blocked SMTP ports & timeouts) or Nodemailer SMTP with IPv4 and port 587<->465 fallback.
 * Never fabricates delivery when unconfigured.
 */
async function sendEmail({ to, subject, html, text }) {
  const plainText = text || html.replace(/<[^>]+>/g, '');
  const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(String(env.smtp.host || '').toLowerCase());
  const preferHttpApi =
    !env.isTest && !isLocal && isHttpEmailConfigured() && env.emailApi?.provider !== 'smtp';

  if (preferHttpApi) {
    try {
      return await sendViaHttpApi({ to, subject, html, text: plainText });
    } catch (httpErr) {
      if (!env.isTest) {
        console.error('[EmailService:Error] HTTP email API failed:', httpErr.message);
      }
      if (!isSmtpCredentialsConfigured()) {
        return {
          delivered: false,
          status: 'failed',
          skipped: false,
          providerMessageId: '',
          reason: httpErr.message,
        };
      }
    }
  }

  const mailer = getTransporter();

  if (!mailer) {
    if (isHttpEmailConfigured()) {
      try {
        return await sendViaHttpApi({ to, subject, html, text: plainText });
      } catch (httpErr) {
        if (!env.isTest) {
          console.error('[EmailService:Error] HTTP email API failed:', httpErr.message);
        }
        return {
          delivered: false,
          status: 'failed',
          skipped: false,
          providerMessageId: '',
          reason: httpErr.message,
        };
      }
    }
    if (env.nodeEnv === 'development') {
      console.info(`[EmailService:Skipped] Email provider not configured | To=${to} | Subject="${subject}"`);
    }
    return {
      delivered: false,
      status: 'skipped',
      skipped: true,
      providerMessageId: '',
      reason: 'Email credentials not configured (set BREVO_API_KEY, RESEND_API_KEY, or SMTP_USER/SMTP_PASS)',
    };
  }

  const mailOptions = {
    from: env.smtp.from,
    to,
    subject,
    text: plainText,
    html,
  };

  try {
    const info = await mailer.sendMail(mailOptions);
    return {
      delivered: true,
      status: 'sent',
      skipped: false,
      providerMessageId: info.messageId || '',
      reason: '',
    };
  } catch (err) {
    // Retry alternate TLS/STARTTLS port (587 <-> 465) on transient network/timeout errors
    if (!isLocal && isNetworkOrTimeoutError(err) && (env.smtp.port === 587 || env.smtp.port === 465)) {
      const altPort = env.smtp.port === 587 ? 465 : 587;
      const altSecure = altPort === 465;
      try {
        const altMailer = createSmtpTransporter({
          host: env.smtp.host,
          port: altPort,
          secure: altSecure,
          user: env.smtp.user,
          pass: env.smtp.pass,
        });
        const info = await altMailer.sendMail(mailOptions);
        return {
          delivered: true,
          status: 'sent',
          skipped: false,
          providerMessageId: info.messageId || '',
          reason: '',
        };
      } catch (altErr) {
        if (!env.isTest) {
          console.error(
            `[EmailService:Error] SMTP failed on ports ${env.smtp.port} and ${altPort} (${altErr.code || 'ERR'}): ${altErr.message}`
          );
        }
      }
    }

    // Fall back to HTTPS email API if configured (works on hosts like Render free tier that block SMTP ports)
    if (isHttpEmailConfigured()) {
      try {
        return await sendViaHttpApi({ to, subject, html, text: plainText });
      } catch (httpErr) {
        if (!env.isTest) {
          console.error('[EmailService:Error] HTTP fallback failed:', httpErr.message);
        }
      }
    }

    if (!env.isTest) {
      const hint = isNetworkOrTimeoutError(err)
        ? ' (Hint: Cloud host may block outbound SMTP ports 587/465; configure BREVO_API_KEY or RESEND_API_KEY for HTTPS delivery)'
        : '';
      console.error(`[EmailService:Error] Send failed (${err.code || 'ERR'}): ${err.message}${hint}`);
    }

    return {
      delivered: false,
      status: 'failed',
      skipped: false,
      providerMessageId: '',
      reason: err.message,
    };
  }
}

async function verifySmtpConnection() {
  if (isHttpEmailConfigured() && env.emailApi?.provider !== 'smtp') {
    return {
      ok: true,
      provider: env.emailApi?.brevoApiKey ? 'brevo' : 'resend',
      reason: '',
    };
  }
  const mailer = getTransporter();
  if (!mailer) {
    return {
      ok: isHttpEmailConfigured(),
      provider: env.emailApi?.brevoApiKey ? 'brevo' : env.emailApi?.resendApiKey ? 'resend' : 'none',
      reason: isHttpEmailConfigured() ? '' : 'Email credentials not configured',
    };
  }
  try {
    await mailer.verify();
    return { ok: true, provider: 'smtp', host: env.smtp.host, port: env.smtp.port };
  } catch (err) {
    return { ok: false, provider: 'smtp', host: env.smtp.host, port: env.smtp.port, reason: err.message, code: err.code || '' };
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
  isSmtpCredentialsConfigured,
  isHttpEmailConfigured,
  normalizeSmtpPassword,
  parseFromHeader,
  sendViaHttpApi,
  verifySmtpConnection,
  resetTransporter,
  escapeHtml,
  sendEmail,
  sendWelcomeEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendGroupInvitationEmail,
  wrapEmailLayout,
};
