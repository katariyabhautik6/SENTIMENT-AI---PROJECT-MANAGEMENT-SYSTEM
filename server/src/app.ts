import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/validate.js';
import activitiesRoutes from './routes/activities.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import attachmentsRoutes from './routes/attachments.routes.js';
import auditRoutes from './routes/audit.routes.js';
import authRoutes from './routes/auth.routes.js';
import calendarRoutes from './routes/calendar.routes.js';
import communicationRoutes from './routes/communication.routes.js';
import dailyReportsRoutes from './routes/dailyReports.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import departmentsRoutes from './routes/departments.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import projectTemplatesRoutes from './routes/projectTemplates.routes.js';
import projectsRoutes from './routes/projects.routes.js';
import rolesRoutes from './routes/roles.routes.js';
import searchRoutes from './routes/search.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import teamsRoutes from './routes/teams.routes.js';
import timeEntriesRoutes from './routes/timeEntries.routes.js';
import usersRoutes from './routes/users.routes.js';

function stripMongoOperators(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(stripMongoOperators);
  }
  if (obj && typeof obj === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = stripMongoOperators(val);
    }
    return clean;
  }
  return obj;
}

function sanitizeQueryInPlace(obj: unknown): void {
  if (Array.isArray(obj)) {
    obj.forEach(sanitizeQueryInPlace);
    return;
  }
  if (obj && typeof obj === 'object') {
    const rec = obj as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete rec[key];
      } else {
        sanitizeQueryInPlace(rec[key]);
      }
    }
  }
}

function securitySanitizerMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripMongoOperators(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    sanitizeQueryInPlace(req.query);
  }

  // CSRF defense-in-depth for cookie-authenticated state-changing requests
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      env.clientOrigin,
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
    ]);
    if (origin && !allowedOrigins.has(origin)) {
      res.status(403).json({ success: false, message: 'Origin check failed.' });
      return;
    }
  }

  next();
}

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(securitySanitizerMiddleware);

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.isProd ? 200 : 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please try again later.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.isProd ? 30 : 250,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many authentication attempts. Please wait a few minutes.',
    },
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'sentiment-ai-pms-api',
      phase: 5,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/roles', rolesRoutes);
  app.use('/api/departments', departmentsRoutes);
  app.use('/api/teams', teamsRoutes);
  app.use('/api/audit-logs', auditRoutes);
  app.use('/api/project-templates', projectTemplatesRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/tasks', tasksRoutes);
  app.use('/api/daily-reports', dailyReportsRoutes);
  app.use('/api/time-entries', timeEntriesRoutes);
  app.use('/api/calendar', calendarRoutes);
  app.use('/api/attachments', attachmentsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/communication', communicationRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/activities', activitiesRoutes);
  app.use('/api/settings', settingsRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ success: false, message: 'API endpoint not found.' });
  });

  app.use(errorHandler);

  return app;
}
