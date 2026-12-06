const IORedis = require('ioredis');
const env = require('./env');

function buildRedisOptions() {
  const baseOpts = {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: false,
    retryStrategy(times) {
      return Math.min(times * 250, 5000);
    },
  };

  if (env.redis.url) {
    return { url: env.redis.url, options: baseOpts };
  }

  return {
    url: null,
    options: {
      ...baseOpts,
      host: env.redis.host,
      port: env.redis.port,
      password: env.redis.password,
      db: env.redis.db,
    },
  };
}

function createRedisConnection(name = 'default') {
  const { url, options } = buildRedisOptions();
  const client = url ? new IORedis(url, options) : new IORedis(options);

  client.on('error', (err) => {
    if (!env.isTest) {
      console.error(`[Redis:${name}] Connection error:`, err.message);
    }
  });

  client.on('connect', () => {
    if (!env.isTest) {
      console.log(`[Redis:${name}] Connected (${env.redis.url ? 'REDIS_URL' : `${env.redis.host}:${env.redis.port}`})`);
    }
  });

  return client;
}

module.exports = { createRedisConnection };
