const path = require('path');
const dotenv = require('dotenv');

// Load server/.env first for server-owned config, falling back to root .env if present
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function cleanEnvString(val) {
  let s = String(val || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

const rawClientUrl = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((u) => u.trim().replace(/\/+$/, ''))
  .find(Boolean) || 'http://localhost:5173';

const smtpUser = cleanEnvString(process.env.SMTP_USER || process.env.EMAIL_USER);
const smtpPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || '';
const smtpHost =
  cleanEnvString(process.env.SMTP_HOST || process.env.EMAIL_HOST) ||
  (smtpUser ? 'smtp.gmail.com' : '');
const smtpPort = parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT, 10) || 587;
const rawSmtpSecure = process.env.SMTP_SECURE ?? process.env.EMAIL_SECURE;
const smtpSecure =
  rawSmtpSecure !== undefined && rawSmtpSecure !== ''
    ? rawSmtpSecure === 'true'
    : smtpPort === 465;

const brevoSenderEmail = cleanEnvString(process.env.BREVO_SENDER_EMAIL);
const brevoSenderName = cleanEnvString(process.env.BREVO_SENDER_NAME) || 'Elvory';
const emailFrom =
  cleanEnvString(process.env.EMAIL_FROM) ||
  (brevoSenderEmail
    ? `${brevoSenderName} <${brevoSenderEmail}>`
    : smtpUser
    ? `Elvory <${smtpUser}>`
    : 'Elvory <noreply@elvory.app>');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parseInt(process.env.PORT, 10) || 5000,
  clientUrl: rawClientUrl,
  serverUrl: (process.env.SERVER_URL || 'http://localhost:5000').trim().replace(/\/+$/, ''),
  serveClient: process.env.SERVE_CLIENT === 'true',
  mongoUri: process.env.MONGO_URI || '',
  redis: {
    url: process.env.REDIS_URL || '',
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB, 10) || 0,
  },
  runEmbeddedWorker: process.env.RUN_EMBEDDED_WORKER === 'true',
  useExternalWorker: process.env.USE_EXTERNAL_WORKER === 'true',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_in_production_32chars',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_in_production_32chars',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  admin: {
    name: process.env.ADMIN_NAME || 'Elvory Admin',
    username: process.env.ADMIN_USERNAME || 'elvory_admin',
    email: process.env.ADMIN_EMAIL || 'admin@elvory.app',
    password: process.env.ADMIN_PASSWORD || '',
  },
  smtp: {
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    user: smtpUser,
    pass: smtpPass,
    from: emailFrom,
  },
  emailApi: {
    provider: cleanEnvString(process.env.EMAIL_PROVIDER).toLowerCase() || 'auto',
    resendApiKey: cleanEnvString(process.env.RESEND_API_KEY),
    brevoApiKey: cleanEnvString(process.env.BREVO_API_KEY),
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  },
  upload: {
    maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 5,
    dir: path.resolve(__dirname, '..', process.env.UPLOAD_DIR || 'uploads'),
  },
};

module.exports = env;
