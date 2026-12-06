const env = require('./env');

function normalizeOrigin(origin) {
  if (!origin || typeof origin !== 'string') return '';
  return origin.trim().replace(/\/+$/, '');
}

function parseAllowedOrigins() {
  const rawValues = [
    process.env.CLIENT_URL || env.clientUrl,
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGINS,
    process.env.ALLOWED_ORIGINS,
  ]
    .filter(Boolean)
    .join(',');

  const origins = rawValues
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  return [...new Set(origins)];
}

function matchesWildcardOrigin(requestOrigin, pattern) {
  if (!pattern.includes('*')) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i').test(requestOrigin);
}

function isOriginAllowed(requestOrigin) {
  if (!requestOrigin) return true;

  const normalizedRequest = normalizeOrigin(requestOrigin);
  const allowed = parseAllowedOrigins();

  for (const entry of allowed) {
    if (entry === '*') return true;
    if (normalizedRequest.toLowerCase() === entry.toLowerCase()) return true;
    if (matchesWildcardOrigin(normalizedRequest, entry)) return true;

    // Permit Vercel preview URLs for any configured *.vercel.app project domain
    const vercelMatch = entry.match(/^https:\/\/([a-z0-9-]+)\.vercel\.app$/i);
    if (vercelMatch) {
      const projectSlug = vercelMatch[1];
      const previewRe = new RegExp(`^https:\\/\\/${projectSlug}-[a-z0-9-]+\\.vercel\\.app$`, 'i');
      if (previewRe.test(normalizedRequest)) return true;
    }
  }

  return false;
}

const corsOptions = {
  origin(requestOrigin, callback) {
    if (isOriginAllowed(requestOrigin)) {
      return callback(null, true);
    }
    if (!env.isTest) {
      console.warn(
        `[CORS] Blocked origin "${requestOrigin}". Allowed origins: ${parseAllowedOrigins().join(', ')}`
      );
    }
    const err = new Error(`CORS policy: Origin ${requestOrigin} is not allowed`);
    err.statusCode = 403;
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 204,
};

module.exports = {
  normalizeOrigin,
  parseAllowedOrigins,
  isOriginAllowed,
  corsOptions,
};
