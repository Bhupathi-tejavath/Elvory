const path = require('path');
const dotenv = require('dotenv');

// Load server/.env first for server-owned config, falling back to root .env if present
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const smtpUser = process.env.SMTP_USER || '';
const smtpHost = process.env.SMTP_HOST || (smtpUser ? 'smtp.gmail.com' : '');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parseInt(process.env.PORT, 10) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  serverUrl: process.env.SERVER_URL || 'http://localhost:5000',
  mongoUri: process.env.MONGO_URI || '',
  redis: {
    url: process.env.REDIS_URL || '',
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB, 10) || 0,
  },
  runEmbeddedWorker: process.env.RUN_EMBEDDED_WORKER === 'true',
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
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: smtpUser,
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || (smtpUser ? `Elvory <${smtpUser}>` : 'Elvory <noreply@elvory.app>'),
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
