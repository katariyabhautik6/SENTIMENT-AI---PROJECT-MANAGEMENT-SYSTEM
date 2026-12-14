import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../utils/tokens.js';

let io: SocketIOServer | null = null;

function parseCookieHeader(cookieStr: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieStr) return result;
  for (const part of cookieStr.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.clientOrigin,
      credentials: true,
    },
    path: '/socket.io',
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = cookies[ACCESS_COOKIE_NAME];

      if (token) {
        const decoded = verifyAccessToken(token);
        const user = await User.findById(decoded.sub).select('_id status').lean();
        if (!user || user.status !== 'ACTIVE') {
          next(new Error('Unauthorized socket session'));
          return;
        }
        socket.data.userId = user._id.toString();
        next();
        return;
      }

      if (!env.isProd && process.env.AUTH_BYPASS === 'true') {
        const adminRole = await Role.findOne({ name: 'ADMIN' }).select('_id').lean();
        const fallback = await User.findOne({
          status: 'ACTIVE',
          ...(adminRole ? { roleId: adminRole._id } : {}),
        })
          .select('_id')
          .lean();
        if (fallback) {
          socket.data.userId = fallback._id.toString();
          next();
          return;
        }
      }

      next(new Error('Authentication required for real-time notifications'));
    } catch {
      next(new Error('Invalid socket session'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string | undefined;
    if (userId) {
      socket.join(`user:${userId}`);
    }
  });

  return io;
}

export function emitNotificationToUser(
  userId: string,
  notification: Record<string, unknown>
): void {
  if (!io) return;
  io.to(`user:${userId}`).emit('notification:new', notification);
}
