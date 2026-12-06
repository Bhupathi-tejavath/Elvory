const mongoose = require('mongoose');
const env = require('./env');

let listenersAttached = false;

/**
 * Masks credentials in a MongoDB connection URI for safe logging.
 */
function maskMongoUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  return uri.replace(/(mongodb(?:\+srv)?:\/\/)([^:@/]+):([^@/]+)@/i, '$1$2:***@');
}

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error('[Database] Mongoose runtime connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    if (!env.isTest) {
      console.warn('[Database] MongoDB connection disconnected.');
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (!env.isTest) {
      console.info('[Database] MongoDB connection reconnected.');
    }
  });
}

/**
 * Unified Mongoose connection implementation for both local Docker MongoDB
 * and production MongoDB Atlas using MONGO_URI.
 */
async function connectDB(uri = env.mongoUri) {
  if (!uri || typeof uri !== 'string' || !uri.trim()) {
    throw new Error(
      'MONGO_URI environment variable is missing. Configure MONGO_URI in .env (local Docker) or production environment variables (MongoDB Atlas).'
    );
  }

  const trimmedUri = uri.trim();
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmedUri)) {
    throw new Error('Invalid MONGO_URI format. Must start with mongodb:// or mongodb+srv://');
  }

  mongoose.set('strictQuery', true);
  attachConnectionListeners();

  try {
    const conn = await mongoose.connect(trimmedUri, {
      autoIndex: true,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
    });

    if (!env.isTest) {
      console.log(
        `[Database] Connected to MongoDB (${conn.connection.name} @ ${conn.connection.host})`
      );
    }

    return conn;
  } catch (err) {
    const safeUri = maskMongoUri(trimmedUri);
    let hint = '';
    if (/auth|authentication/i.test(err.message)) {
      hint = ' Check username, password, and authSource in MONGO_URI.';
    } else if (/ECONNREFUSED|ENOTFOUND|querySrv/i.test(err.message)) {
      hint = ' Verify that your Docker MongoDB container or MongoDB Atlas cluster is reachable.';
    }
    const wrapped = new Error(
      `Failed to connect to MongoDB (${safeUri}): ${err.message}.${hint}`
    );
    wrapped.cause = err;
    throw wrapped;
  }
}

/**
 * Disconnect from MongoDB cleanly.
 */
async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB, maskMongoUri };
