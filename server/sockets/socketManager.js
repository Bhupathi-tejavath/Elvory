const { Server } = require('socket.io');
const env = require('../config/env');
const { corsOptions } = require('../config/cors');
const { verifyAccessToken } = require('../utils/tokens');
const { createRedisConnection } = require('../config/redis');
const GroupMember = require('../models/GroupMember');
const User = require('../models/User');

let io = null;
let pubClient = null;
let subClient = null;
const SOCKET_CHANNEL = 'taskflow:socket-events';

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: corsOptions,
  });

  // Subscribe to Redis pub/sub so separate worker processes can emit live Socket.IO events
  if (!env.isTest) {
    try {
      subClient = createRedisConnection('socket-sub');
      subClient.subscribe(SOCKET_CHANNEL).catch((err) => {
        console.warn('[Socket] Redis subscribe failed:', err.message);
      });
      subClient.on('message', (channel, raw) => {
        if (channel !== SOCKET_CHANNEL || !io) return;
        try {
          const { room, event, payload } = JSON.parse(raw);
          if (room && event) {
            io.to(room).emit(event, payload);
          }
        } catch (err) {
          console.error('[Socket] Invalid Redis pub/sub payload:', err.message);
        }
      });
    } catch (err) {
      console.warn('[Socket] Redis pub/sub unavailable:', err.message);
    }
  }

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const decoded = verifyAccessToken(token);
      const user = await User.findById(decoded.sub).select('_id name username role status');
      if (!user || user.status === 'suspended') {
        return next(new Error('Unauthorized'));
      }
      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = String(socket.user._id);
    socket.join(`user:${userId}`);

    try {
      const memberships = await GroupMember.find({ user: userId }).select('group');
      for (const m of memberships) {
        socket.join(`group:${String(m.group)}`);
      }
    } catch (err) {
      console.error('[Socket] Error joining group rooms:', err.message);
    }

    socket.on('group:join', async (groupId) => {
      if (!groupId) return;
      const member = await GroupMember.findOne({ group: groupId, user: userId }).select('_id');
      if (member) {
        socket.join(`group:${groupId}`);
      }
    });

    socket.on('group:leave', (groupId) => {
      if (groupId) socket.leave(`group:${groupId}`);
    });
  });

  return io;
}

function getPubClient() {
  if (!pubClient && !env.isTest) {
    pubClient = createRedisConnection('socket-pub');
  }
  return pubClient;
}

function publishOrEmit(room, event, payload) {
  if (io) {
    io.to(room).emit(event, payload);
    return;
  }
  // Called from standalone worker process without local Socket.IO server -> publish via Redis
  const pub = getPubClient();
  if (pub) {
    pub.publish(SOCKET_CHANNEL, JSON.stringify({ room, event, payload })).catch(() => {});
  }
}

function getIO() {
  return io;
}

function emitToUser(userId, event, payload) {
  if (!userId) return;
  publishOrEmit(`user:${String(userId)}`, event, payload);
}

function emitToGroup(groupId, event, payload) {
  if (!groupId) return;
  publishOrEmit(`group:${String(groupId)}`, event, payload);
}

async function closeSocketRedis() {
  if (subClient) await subClient.quit().catch(() => {});
  if (pubClient) await pubClient.quit().catch(() => {});
  subClient = null;
  pubClient = null;
}

module.exports = {
  initSocket,
  getIO,
  emitToUser,
  emitToGroup,
  closeSocketRedis,
};
