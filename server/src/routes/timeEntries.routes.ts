import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Project } from '../models/Project.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { canViewProject } from '../services/projectAccess.js';
import { recalculateTaskActualHours } from '../services/taskAccess.js';
import { manualTimeEntrySchema, startTimerSchema } from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function computeCurrentSeconds(entry: {
  status: string;
  accumulatedSeconds: number;
  lastResumedAt?: Date | null;
  durationSeconds: number;
}): number {
  if (entry.status === 'COMPLETED') return entry.durationSeconds;
  if (entry.status === 'PAUSED') return entry.accumulatedSeconds;
  if (entry.status === 'RUNNING' && entry.lastResumedAt) {
    const delta = Math.max(0, Math.floor((Date.now() - new Date(entry.lastResumedAt).getTime()) / 1000));
    return entry.accumulatedSeconds + delta;
  }
  return entry.accumulatedSeconds;
}

// GET /api/time-entries — Entries, active timer, and today/week/project/task totals
router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const employeeFilter =
      auth.roleName === 'ADMIN' && req.query.employeeId
        ? { employeeId: String(req.query.employeeId) }
        : { employeeId: auth.id };

    const entries = await TimeEntry.find(employeeFilter)
      .populate('projectId', 'name projectCode')
      .populate('taskId', 'taskKey title')
      .populate('employeeId', 'fullName employeeId')
      .sort({ startTime: -1 })
      .limit(100)
      .lean();

    const activeTimerRaw = entries.find(
      (e) => e.status === 'RUNNING' || e.status === 'PAUSED'
    );

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);

    let todaySeconds = 0;
    let weeklySeconds = 0;
    const byProjectMap = new Map<string, { projectId: string; name: string; seconds: number }>();
    const byTaskMap = new Map<string, { taskId: string; taskKey: string; title: string; seconds: number }>();

    const serialized = entries.map((e) => {
      const proj = e.projectId as unknown as {
        _id: { toString(): string };
        name: string;
        projectCode: string;
      } | null;
      const task = e.taskId as unknown as {
        _id: { toString(): string };
        taskKey: string;
        title: string;
      } | null;
      const emp = e.employeeId as unknown as {
        _id: { toString(): string };
        fullName: string;
        employeeId: string;
      } | null;

      const effectiveSeconds = computeCurrentSeconds(e);
      if (e.status === 'COMPLETED') {
        const start = new Date(e.startTime);
        if (start >= startOfToday) todaySeconds += effectiveSeconds;
        if (start >= startOfWeek) weeklySeconds += effectiveSeconds;

        if (proj) {
          const pid = proj._id.toString();
          const prev = byProjectMap.get(pid) ?? {
            projectId: pid,
            name: `${proj.projectCode} — ${proj.name}`,
            seconds: 0,
          };
          prev.seconds += effectiveSeconds;
          byProjectMap.set(pid, prev);
        }

        if (task) {
          const tid = task._id.toString();
          const prev = byTaskMap.get(tid) ?? {
            taskId: tid,
            taskKey: task.taskKey,
            title: task.title,
            seconds: 0,
          };
          prev.seconds += effectiveSeconds;
          byTaskMap.set(tid, prev);
        }
      }

      return {
        id: e._id.toString(),
        employee: emp
          ? { id: emp._id.toString(), fullName: emp.fullName, employeeId: emp.employeeId }
          : null,
        project: proj
          ? { id: proj._id.toString(), name: proj.name, projectCode: proj.projectCode }
          : null,
        task: task
          ? { id: task._id.toString(), taskKey: task.taskKey, title: task.title }
          : null,
        startTime: e.startTime,
        lastResumedAt: e.lastResumedAt,
        endTime: e.endTime,
        durationSeconds: effectiveSeconds,
        accumulatedSeconds: e.accumulatedSeconds,
        description: e.description,
        entryType: e.entryType,
        status: e.status,
      };
    });

    const activeTimer = activeTimerRaw
      ? serialized.find((s) => s.id === activeTimerRaw._id.toString()) ?? null
      : null;

    res.json({
      success: true,
      data: {
        items: serialized,
        activeTimer,
        summary: {
          todayHours: Math.round((todaySeconds / 3600) * 100) / 100,
          weeklyHours: Math.round((weeklySeconds / 3600) * 100) / 100,
          byProject: [...byProjectMap.values()].map((p) => ({
            ...p,
            hours: Math.round((p.seconds / 3600) * 100) / 100,
          })),
          byTask: [...byTaskMap.values()].map((t) => ({
            ...t,
            hours: Math.round((t.seconds / 3600) * 100) / 100,
          })),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/time-entries/start
router.post('/start', validateBody(startTimerSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const { projectId, taskId, description } = req.body as {
      projectId: string;
      taskId: string;
      description: string;
    };

    const activeExisting = await TimeEntry.findOne({
      employeeId: auth.id,
      status: { $in: ['RUNNING', 'PAUSED'] },
    }).lean();

    if (activeExisting) {
      res.status(409).json({
        success: false,
        message: 'You already have an active timer. Stop it before starting a new one.',
      });
      return;
    }

    const [project, task] = await Promise.all([
      Project.findById(projectId),
      ProjectTask.findOne({ _id: taskId, projectId }),
    ]);

    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden: unauthorized project.' });
      return;
    }
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found in selected project.' });
      return;
    }

    const now = new Date();
    const created = await TimeEntry.create({
      employeeId: auth.id,
      projectId: project._id,
      taskId: task._id,
      startTime: now,
      lastResumedAt: now,
      durationSeconds: 0,
      accumulatedSeconds: 0,
      description,
      entryType: 'timer',
      status: 'RUNNING',
    });

    res.status(201).json({
      success: true,
      data: {
        timer: {
          id: created._id.toString(),
          status: created.status,
          startTime: created.startTime,
          lastResumedAt: created.lastResumedAt,
          accumulatedSeconds: 0,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/time-entries/:id/pause
router.post('/:id/pause', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const entry = await TimeEntry.findOne({ _id: req.params.id, employeeId: auth.id });
    if (!entry) {
      res.status(404).json({ success: false, message: 'Time entry not found.' });
      return;
    }
    if (entry.status !== 'RUNNING') {
      res.status(400).json({ success: false, message: 'Only a running timer can be paused.' });
      return;
    }

    const elapsed = entry.lastResumedAt
      ? Math.max(0, Math.floor((Date.now() - entry.lastResumedAt.getTime()) / 1000))
      : 0;
    entry.accumulatedSeconds += elapsed;
    entry.lastResumedAt = null;
    entry.status = 'PAUSED';
    await entry.save();

    res.json({
      success: true,
      data: { status: entry.status, accumulatedSeconds: entry.accumulatedSeconds },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/time-entries/:id/resume
router.post('/:id/resume', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const entry = await TimeEntry.findOne({ _id: req.params.id, employeeId: auth.id });
    if (!entry) {
      res.status(404).json({ success: false, message: 'Time entry not found.' });
      return;
    }
    if (entry.status !== 'PAUSED') {
      res.status(400).json({ success: false, message: 'Only a paused timer can be resumed.' });
      return;
    }

    entry.lastResumedAt = new Date();
    entry.status = 'RUNNING';
    await entry.save();

    res.json({
      success: true,
      data: {
        status: entry.status,
        lastResumedAt: entry.lastResumedAt,
        accumulatedSeconds: entry.accumulatedSeconds,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/time-entries/:id/stop — Authoritative backend duration calculation
router.post('/:id/stop', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const entry = await TimeEntry.findOne({ _id: req.params.id, employeeId: auth.id });
    if (!entry) {
      res.status(404).json({ success: false, message: 'Time entry not found.' });
      return;
    }
    if (entry.status === 'COMPLETED') {
      res.status(400).json({ success: false, message: 'Timer is already stopped.' });
      return;
    }

    const now = new Date();
    if (entry.status === 'RUNNING' && entry.lastResumedAt) {
      const elapsed = Math.max(0, Math.floor((now.getTime() - entry.lastResumedAt.getTime()) / 1000));
      entry.accumulatedSeconds += elapsed;
    }

    // Ensure at least 1 second recorded for short valid runs
    entry.durationSeconds = Math.max(1, Math.round(entry.accumulatedSeconds));
    entry.endTime = now;
    entry.lastResumedAt = null;
    entry.status = 'COMPLETED';
    await entry.save();

    const actualHours = await recalculateTaskActualHours(entry.taskId);

    res.json({
      success: true,
      data: {
        id: entry._id.toString(),
        durationSeconds: entry.durationSeconds,
        actualTaskHours: actualHours,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/time-entries/manual — Validated manual entry with overlap prevention
router.post('/manual', validateBody(manualTimeEntrySchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const { projectId, taskId, startTime, endTime, description } = req.body as {
      projectId: string;
      taskId: string;
      startTime: string;
      endTime: string;
      description: string;
    };

    const start = new Date(startTime);
    const end = new Date(endTime);
    const durationSeconds = Math.round((end.getTime() - start.getTime()) / 1000);

    if (durationSeconds <= 0 || durationSeconds > 24 * 3600) {
      res.status(400).json({
        success: false,
        message: 'Manual time entry duration must be between 1 second and 24 hours.',
      });
      return;
    }

    const [project, task] = await Promise.all([
      Project.findById(projectId),
      ProjectTask.findOne({ _id: taskId, projectId }),
    ]);

    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden: unauthorized project.' });
      return;
    }
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found in selected project.' });
      return;
    }

    // Overlap check against completed entries for this employee
    const overlapping = await TimeEntry.findOne({
      employeeId: auth.id,
      status: 'COMPLETED',
      startTime: { $lt: end },
      endTime: { $gt: start },
    }).lean();

    if (overlapping) {
      res.status(409).json({
        success: false,
        message: 'Time entry overlaps with an existing logged session.',
      });
      return;
    }

    const created = await TimeEntry.create({
      employeeId: auth.id,
      projectId: project._id,
      taskId: task._id,
      startTime: start,
      endTime: end,
      durationSeconds,
      accumulatedSeconds: durationSeconds,
      description,
      entryType: 'manual',
      status: 'COMPLETED',
    });

    const actualHours = await recalculateTaskActualHours(task._id);

    res.status(201).json({
      success: true,
      data: {
        entry: {
          id: created._id.toString(),
          durationSeconds: created.durationSeconds,
          actualTaskHours: actualHours,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
