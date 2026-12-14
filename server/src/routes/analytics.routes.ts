import { Router } from 'express';
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { requireAuth } from '../middleware/auth.js';
import type { AuthUserContext } from '../middleware/auth.js';
import { DailyReport } from '../models/DailyReport.js';
import { Project } from '../models/Project.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { Team } from '../models/Team.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { User } from '../models/User.js';
import { buildProjectVisibilityFilter } from '../services/projectAccess.js';

const router = Router();

router.use(requireAuth);

interface AnalyticsFilters {
  startDate?: string;
  endDate?: string;
  projectId?: string;
  departmentId?: string;
  teamId?: string;
  employeeId?: string;
  taskStatus?: string;
}

async function computeAuthorizedAnalytics(auth: AuthUserContext, filters: AnalyticsFilters) {
  const isPersonalOnly = auth.roleName === 'EMPLOYEE' || auth.roleName === 'INTERN';
  const visFilter = buildProjectVisibilityFilter(auth, isPersonalOnly ? 'my' : 'all');

  const projClauses: Record<string, unknown>[] = [visFilter, { isArchived: { $ne: true } }];
  if (filters.projectId && mongoose.isValidObjectId(filters.projectId)) {
    projClauses.push({ _id: filters.projectId });
  }
  if (filters.teamId && mongoose.isValidObjectId(filters.teamId)) {
    projClauses.push({ teamId: filters.teamId });
  }

  const projects = await Project.find(
    projClauses.length === 1 ? projClauses[0] : { $and: projClauses }
  )
    .populate('projectManagerId', 'fullName employeeId')
    .populate('teamId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const projectIds = projects.map((p) => p._id);

  // Employee scope filter (Department / Team / Specific Employee)
  let scopedUserIds: mongoose.Types.ObjectId[] | null = null;
  if (filters.departmentId && mongoose.isValidObjectId(filters.departmentId)) {
    const deptUsers = await User.find({ departmentId: filters.departmentId }).select('_id').lean();
    scopedUserIds = deptUsers.map((u) => u._id as mongoose.Types.ObjectId);
  }
  if (filters.teamId && mongoose.isValidObjectId(filters.teamId)) {
    const teamDoc = await Team.findById(filters.teamId).select('memberIds teamLeadId').lean();
    if (teamDoc) {
      const teamSet = new Set<string>(teamDoc.memberIds.map(String));
      if (teamDoc.teamLeadId) teamSet.add(teamDoc.teamLeadId.toString());
      scopedUserIds = [...teamSet].map((id) => new mongoose.Types.ObjectId(id));
    }
  }

  const taskClauses: Record<string, unknown>[] = [
    { projectId: { $in: projectIds }, status: { $ne: 'Cancelled' } },
  ];
  if (isPersonalOnly) {
    taskClauses.push({ $or: [{ assigneeId: auth.id }, { collaboratorIds: auth.id }] });
  }
  if (filters.employeeId && mongoose.isValidObjectId(filters.employeeId)) {
    taskClauses.push({ assigneeId: filters.employeeId });
  } else if (scopedUserIds) {
    taskClauses.push({ assigneeId: { $in: scopedUserIds } });
  }
  if (filters.taskStatus) {
    taskClauses.push({ status: filters.taskStatus });
  }
  if (filters.startDate || filters.endDate) {
    const dateRange: Record<string, Date> = {};
    if (filters.startDate) dateRange.$gte = new Date(filters.startDate);
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      end.setHours(23, 59, 59, 999);
      dateRange.$lte = end;
    }
    taskClauses.push({ createdAt: dateRange });
  }

  const tasks = await ProjectTask.find(
    taskClauses.length === 1 ? taskClauses[0] : { $and: taskClauses }
  )
    .populate('projectId', 'name projectCode')
    .populate('assigneeId', 'fullName employeeId designation')
    .lean();

  const timeClauses: Record<string, unknown>[] = [
    { projectId: { $in: projectIds }, status: 'COMPLETED' },
  ];
  if (isPersonalOnly) {
    timeClauses.push({ employeeId: auth.id });
  } else if (filters.employeeId && mongoose.isValidObjectId(filters.employeeId)) {
    timeClauses.push({ employeeId: filters.employeeId });
  } else if (scopedUserIds) {
    timeClauses.push({ employeeId: { $in: scopedUserIds } });
  }
  if (filters.startDate || filters.endDate) {
    const dr: Record<string, Date> = {};
    if (filters.startDate) dr.$gte = new Date(filters.startDate);
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      end.setHours(23, 59, 59, 999);
      dr.$lte = end;
    }
    timeClauses.push({ startTime: dr });
  }

  const dwrClauses: Record<string, unknown>[] = [{ projectId: { $in: projectIds } }];
  if (isPersonalOnly) dwrClauses.push({ employeeId: auth.id });
  else if (filters.employeeId && mongoose.isValidObjectId(filters.employeeId)) {
    dwrClauses.push({ employeeId: filters.employeeId });
  }

  const [timeEntries, reports, teams] = await Promise.all([
    TimeEntry.find(timeClauses.length === 1 ? timeClauses[0] : { $and: timeClauses })
      .populate('projectId', 'name projectCode')
      .populate('taskId', 'taskKey title')
      .populate('employeeId', 'fullName employeeId')
      .lean(),
    DailyReport.find(dwrClauses.length === 1 ? dwrClauses[0] : { $and: dwrClauses })
      .populate('employeeId', 'fullName employeeId')
      .populate('projectId', 'name projectCode')
      .sort({ reportDate: -1 })
      .lean(),
    Team.find({
      status: 'ACTIVE',
      ...(filters.teamId && mongoose.isValidObjectId(filters.teamId) ? { _id: filters.teamId } : {}),
    })
      .select('name memberIds teamLeadId')
      .lean(),
  ]);

  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  // A. PROJECT ANALYTICS
  const totalProjects = projects.length;
  const activeProjects = projects.filter(
    (p) => p.status === 'Active' || p.status === 'In Review'
  ).length;
  const completedProjects = projects.filter((p) => p.status === 'Completed').length;
  const onHoldProjects = projects.filter((p) => p.status === 'On Hold').length;
  const delayedProjects = projects.filter(
    (p) =>
      p.status !== 'Completed' &&
      p.status !== 'Cancelled' &&
      new Date(p.deadline) < todayStart
  ).length;
  const avgCompletion =
    totalProjects > 0
      ? Math.round(projects.reduce((sum, p) => sum + (p.progress ?? 0), 0) / totalProjects)
      : 0;

  const projectStatusDist = ['Planning', 'Active', 'On Hold', 'In Review', 'Completed', 'Cancelled'].map(
    (st) => ({
      name: st,
      count: projects.filter((p) => p.status === st).length,
    })
  );

  const projectProgressList = projects.map((p) => ({
    id: p._id.toString(),
    projectCode: p.projectCode,
    name: p.name,
    status: p.status,
    progress: p.progress ?? 0,
    deadline: p.deadline,
  }));

  // B. TASK ANALYTICS
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'In Progress').length;
  const awaitingReviewTasks = tasks.filter((t) => t.status === 'In Review').length;
  const blockedTasks = tasks.filter((t) => t.status === 'Blocked').length;
  const overdueTasks = tasks.filter(
    (t) => t.dueDate && new Date(t.dueDate) < todayStart && t.status !== 'Completed'
  ).length;

  const taskStatusDist = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Completed'].map(
    (st) => ({
      name: st,
      count: tasks.filter((t) => t.status === st).length,
    })
  );

  const taskPriorityDist = ['Low', 'Medium', 'High', 'Urgent'].map((pr) => ({
    priority: pr,
    count: tasks.filter((t) => t.priority === pr).length,
  }));

  const overdueByProject = projects
    .map((p) => ({
      project: p.projectCode,
      overdue: tasks.filter((t) => {
        const pid = (t.projectId as unknown as { _id: { toString(): string } })?._id?.toString();
        return (
          pid === p._id.toString() &&
          t.dueDate &&
          new Date(t.dueDate) < todayStart &&
          t.status !== 'Completed'
        );
      }).length,
    }))
    .filter((x) => x.overdue > 0);

  // Tasks completed over recent 6 months
  const monthNames = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const tasksCompletedOverTime = monthNames.map((m, idx) => ({
    month: m,
    completed: tasks.filter((t) => {
      if (t.status !== 'Completed') return false;
      const d = new Date(t.updatedAt ?? t.createdAt);
      return d.getMonth() === 6 + idx;
    }).length,
  }));

  // C. TEAM ANALYTICS
  const teamAnalytics = teams.map((team) => {
    const memberSet = new Set(team.memberIds.map(String));
    if (team.teamLeadId) memberSet.add(team.teamLeadId.toString());

    const teamTasks = tasks.filter((t) => {
      const aid = (t.assigneeId as unknown as { _id: { toString(): string } } | null)?._id?.toString();
      return aid ? memberSet.has(aid) : false;
    });
    const done = teamTasks.filter((t) => t.status === 'Completed').length;
    const pending = teamTasks.filter((t) => t.status !== 'Completed').length;
    const delayed = teamTasks.filter(
      (t) => t.dueDate && new Date(t.dueDate) < todayStart && t.status !== 'Completed'
    ).length;

    return {
      team: team.name,
      assigned: teamTasks.length,
      completed: done,
      pending,
      delayed,
      productivityPct: teamTasks.length ? Math.round((done / teamTasks.length) * 100) : 0,
    };
  });

  // D. EMPLOYEE WORK REPORTS
  const empMap = new Map<
    string,
    {
      employeeId: string;
      employeeName: string;
      projectName: string;
      tasksCompleted: number;
      activeWorkload: number;
      hoursLogged: number;
      latestDwrStatus: string;
    }
  >();

  for (const t of tasks) {
    const emp = t.assigneeId as unknown as {
      _id: { toString(): string };
      fullName: string;
      employeeId: string;
    } | null;
    const proj = t.projectId as unknown as { name: string; projectCode: string } | null;
    if (!emp) continue;

    const key = emp._id.toString();
    const row = empMap.get(key) ?? {
      employeeId: emp.employeeId,
      employeeName: emp.fullName,
      projectName: proj ? `${proj.projectCode} — ${proj.name}` : '—',
      tasksCompleted: 0,
      activeWorkload: 0,
      hoursLogged: 0,
      latestDwrStatus: 'None',
    };
    if (t.status === 'Completed') row.tasksCompleted += 1;
    else row.activeWorkload += 1;
    empMap.set(key, row);
  }

  for (const te of timeEntries) {
    const emp = te.employeeId as unknown as {
      _id: { toString(): string };
      fullName: string;
      employeeId: string;
    } | null;
    const proj = te.projectId as unknown as { name: string; projectCode: string } | null;
    if (!emp) continue;
    const key = emp._id.toString();
    const row = empMap.get(key) ?? {
      employeeId: emp.employeeId,
      employeeName: emp.fullName,
      projectName: proj ? `${proj.projectCode} — ${proj.name}` : '—',
      tasksCompleted: 0,
      activeWorkload: 0,
      hoursLogged: 0,
      latestDwrStatus: 'None',
    };
    row.hoursLogged = Math.round((row.hoursLogged + te.durationSeconds / 3600) * 100) / 100;
    empMap.set(key, row);
  }

  for (const rep of reports) {
    const emp = rep.employeeId as unknown as { _id: { toString(): string } } | null;
    if (!emp) continue;
    const row = empMap.get(emp._id.toString());
    if (row && row.latestDwrStatus === 'None') {
      row.latestDwrStatus = rep.status;
    }
  }

  // E. TIME ANALYTICS
  const totalSeconds = timeEntries.reduce((s, e) => s + (e.durationSeconds ?? 0), 0);
  const totalLoggedHours = Math.round((totalSeconds / 3600) * 100) / 100;

  const hoursByProjectMap = new Map<string, { label: string; hours: number }>();
  const hoursByTaskMap = new Map<string, { label: string; hours: number }>();
  const hoursByEmployeeMap = new Map<string, { label: string; hours: number }>();

  for (const te of timeEntries) {
    const hrs = te.durationSeconds / 3600;
    const proj = te.projectId as unknown as { _id: { toString(): string }; projectCode: string; name: string } | null;
    const task = te.taskId as unknown as { _id: { toString(): string }; taskKey: string; title: string } | null;
    const emp = te.employeeId as unknown as { _id: { toString(): string }; fullName: string } | null;

    if (proj) {
      const k = proj._id.toString();
      const prev = hoursByProjectMap.get(k) ?? { label: `${proj.projectCode} — ${proj.name}`, hours: 0 };
      prev.hours = Math.round((prev.hours + hrs) * 100) / 100;
      hoursByProjectMap.set(k, prev);
    }
    if (task) {
      const k = task._id.toString();
      const prev = hoursByTaskMap.get(k) ?? { label: `${task.taskKey} — ${task.title}`, hours: 0 };
      prev.hours = Math.round((prev.hours + hrs) * 100) / 100;
      hoursByTaskMap.set(k, prev);
    }
    if (emp) {
      const k = emp._id.toString();
      const prev = hoursByEmployeeMap.get(k) ?? { label: emp.fullName, hours: 0 };
      prev.hours = Math.round((prev.hours + hrs) * 100) / 100;
      hoursByEmployeeMap.set(k, prev);
    }
  }

  const weekAgo = new Date(todayStart);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const monthAgo = new Date(todayStart);
  monthAgo.setDate(monthAgo.getDate() - 30);

  const weeklyHours =
    Math.round(
      (timeEntries
        .filter((e) => new Date(e.startTime) >= weekAgo)
        .reduce((s, e) => s + e.durationSeconds, 0) /
        3600) *
        100
    ) / 100;
  const monthlyHours =
    Math.round(
      (timeEntries
        .filter((e) => new Date(e.startTime) >= monthAgo)
        .reduce((s, e) => s + e.durationSeconds, 0) /
        3600) *
        100
    ) / 100;

  return {
    projectAnalytics: {
      totalProjects,
      activeProjects,
      completedProjects,
      onHoldProjects,
      delayedProjects,
      completionPercentage: avgCompletion,
      statusDistribution: projectStatusDist,
      projectProgress: projectProgressList,
    },
    taskAnalytics: {
      totalTasks,
      completedTasks,
      inProgressTasks,
      overdueTasks,
      blockedTasks,
      awaitingReviewTasks,
      statusDistribution: taskStatusDist,
      priorityDistribution: taskPriorityDist,
      completedOverTime: tasksCompletedOverTime,
      overdueByProject,
    },
    teamAnalytics,
    employeeWorkReports: [...empMap.values()],
    timeAnalytics: {
      totalLoggedHours,
      weeklyHours,
      monthlyHours,
      byProject: [...hoursByProjectMap.values()],
      byTask: [...hoursByTaskMap.values()].slice(0, 10),
      byEmployee: [...hoursByEmployeeMap.values()],
    },
  };
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

router.get('/overview', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const data = await computeAuthorizedAnalytics(auth, {
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      projectId: req.query.projectId ? String(req.query.projectId) : undefined,
      departmentId: req.query.departmentId ? String(req.query.departmentId) : undefined,
      teamId: req.query.teamId ? String(req.query.teamId) : undefined,
      employeeId: req.query.employeeId ? String(req.query.employeeId) : undefined,
      taskStatus: req.query.taskStatus ? String(req.query.taskStatus) : undefined,
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const format = String(req.query.format ?? 'csv').toLowerCase();
    const filters: AnalyticsFilters = {
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      projectId: req.query.projectId ? String(req.query.projectId) : undefined,
      departmentId: req.query.departmentId ? String(req.query.departmentId) : undefined,
      teamId: req.query.teamId ? String(req.query.teamId) : undefined,
      employeeId: req.query.employeeId ? String(req.query.employeeId) : undefined,
      taskStatus: req.query.taskStatus ? String(req.query.taskStatus) : undefined,
    };

    const analytics = await computeAuthorizedAnalytics(auth, filters);
    const filterDesc = `Generated: ${new Date().toISOString().slice(0, 10)} | Scope: ${auth.roleName}`;

    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="sentiment-ai-analytics-report.pdf"'
      );

      const doc = new PDFDocument({ margin: 45, size: 'A4' });
      doc.pipe(res);

      doc.fontSize(18).fillColor('#0F172A').text('SENTIMENT AI PMS — Analytics & Work Report');
      doc.fontSize(10).fillColor('#64748B').text(filterDesc);
      doc.moveDown(1);

      doc.fontSize(13).fillColor('#1E293B').text('1. Project Summary');
      doc.fontSize(10).fillColor('#334155').text(
        `Total: ${analytics.projectAnalytics.totalProjects} | Active: ${analytics.projectAnalytics.activeProjects} | Completed: ${analytics.projectAnalytics.completedProjects} | On Hold: ${analytics.projectAnalytics.onHoldProjects} | Delayed: ${analytics.projectAnalytics.delayedProjects} | Avg Completion: ${analytics.projectAnalytics.completionPercentage}%`
      );
      doc.moveDown(0.75);

      doc.fontSize(13).fillColor('#1E293B').text('2. Task Summary');
      doc.fontSize(10).fillColor('#334155').text(
        `Total: ${analytics.taskAnalytics.totalTasks} | Completed: ${analytics.taskAnalytics.completedTasks} | In Progress: ${analytics.taskAnalytics.inProgressTasks} | Awaiting Review: ${analytics.taskAnalytics.awaitingReviewTasks} | Blocked: ${analytics.taskAnalytics.blockedTasks} | Overdue: ${analytics.taskAnalytics.overdueTasks}`
      );
      doc.moveDown(0.75);

      doc.fontSize(13).fillColor('#1E293B').text('3. Time Summary');
      doc.fontSize(10).fillColor('#334155').text(
        `Total Logged Hours: ${analytics.timeAnalytics.totalLoggedHours}h | Weekly: ${analytics.timeAnalytics.weeklyHours}h | Monthly: ${analytics.timeAnalytics.monthlyHours}h`
      );
      doc.moveDown(1);

      doc.fontSize(13).fillColor('#1E293B').text('4. Project Breakdown');
      if (analytics.projectAnalytics.projectProgress.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No projects match selected filters.');
      } else {
        for (const p of analytics.projectAnalytics.projectProgress.slice(0, 25)) {
          doc
            .fontSize(10)
            .fillColor('#334155')
            .text(`${p.projectCode} — ${p.name} | Status: ${p.status} | Progress: ${p.progress}%`);
        }
      }
      doc.moveDown(1);

      doc.fontSize(13).fillColor('#1E293B').text('5. Employee Work Reports');
      if (analytics.employeeWorkReports.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No employee work records match selected filters.');
      } else {
        for (const row of analytics.employeeWorkReports.slice(0, 25)) {
          doc
            .fontSize(10)
            .fillColor('#334155')
            .text(
              `${row.employeeName} (${row.employeeId}) | Completed: ${row.tasksCompleted} | Open: ${row.activeWorkload} | Hours: ${row.hoursLogged}h | DWR: ${row.latestDwrStatus}`
            );
        }
      }

      doc.end();
      return;
    }

    // CSV Export (authorized data only, zero passwords/secrets)
    const lines: string[] = [
      'SENTIMENT AI PMS — Analytics & Work Report',
      csvCell(filterDesc),
      '',
      'Section,Metric,Value',
      `Projects,Total Projects,${analytics.projectAnalytics.totalProjects}`,
      `Projects,Active Projects,${analytics.projectAnalytics.activeProjects}`,
      `Projects,Completed Projects,${analytics.projectAnalytics.completedProjects}`,
      `Projects,Delayed Projects,${analytics.projectAnalytics.delayedProjects}`,
      `Projects,Completion %,${analytics.projectAnalytics.completionPercentage}%`,
      `Tasks,Total Tasks,${analytics.taskAnalytics.totalTasks}`,
      `Tasks,Completed Tasks,${analytics.taskAnalytics.completedTasks}`,
      `Tasks,Overdue Tasks,${analytics.taskAnalytics.overdueTasks}`,
      `Time,Total Logged Hours,${analytics.timeAnalytics.totalLoggedHours}`,
      '',
      'Project Code,Project Name,Status,Progress %',
      ...analytics.projectAnalytics.projectProgress.map((p) =>
        [csvCell(p.projectCode), csvCell(p.name), csvCell(p.status), `${p.progress}%`].join(',')
      ),
      '',
      'Employee ID,Employee Name,Project,Tasks Completed,Active Workload,Hours Logged,Latest DWR Status',
      ...analytics.employeeWorkReports.map((r) =>
        [
          csvCell(r.employeeId),
          csvCell(r.employeeName),
          csvCell(r.projectName),
          r.tasksCompleted,
          r.activeWorkload,
          r.hoursLogged,
          csvCell(r.latestDwrStatus),
        ].join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="sentiment-ai-analytics-report.csv"'
    );
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

export default router;
