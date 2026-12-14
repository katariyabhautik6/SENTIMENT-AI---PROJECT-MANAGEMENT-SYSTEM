import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Attachment } from '../models/Attachment.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { ProjectDiscussion } from '../models/ProjectDiscussion.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { buildProjectVisibilityFilter } from '../services/projectAccess.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const q = String(req.query.q ?? '').trim();

    if (q.length < 2) {
      res.json({
        success: true,
        data: {
          projects: [],
          tasks: [],
          employees: [],
          teams: [],
          departments: [],
          discussions: [],
          files: [],
        },
      });
      return;
    }

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const authorizedProjects = await Project.find({
      $and: [visFilter, { isArchived: { $ne: true } }],
    })
      .select('_id name projectCode')
      .lean();
    const authorizedProjectIds = authorizedProjects.map((p) => p._id);

    const canReadUsers = auth.roleName === 'ADMIN' || auth.permissions.includes('users:read');
    const canReadTeams = auth.roleName === 'ADMIN' || auth.permissions.includes('teams:read');
    const canReadDepts =
      auth.roleName === 'ADMIN' || auth.permissions.includes('departments:read');

    const [projects, tasks, employees, teams, departments, discussions, files] = await Promise.all([
      Project.find({
        $and: [
          visFilter,
          { isArchived: { $ne: true } },
          { $or: [{ name: regex }, { projectCode: regex }, { clientName: regex }] },
        ],
      })
        .select('name projectCode status projectType')
        .limit(5)
        .lean(),
      ProjectTask.find({
        projectId: { $in: authorizedProjectIds },
        $or: [{ title: regex }, { taskKey: regex }, { tags: regex }],
      })
        .select('taskKey title status priority')
        .limit(5)
        .lean(),
      canReadUsers
        ? User.find({
            $or: [{ fullName: regex }, { employeeId: regex }, { designation: regex }],
          })
            .select('fullName employeeId designation')
            .limit(5)
            .lean()
        : Promise.resolve([]),
      canReadTeams
        ? Team.find({ $or: [{ name: regex }, { description: regex }] })
            .select('name status')
            .limit(5)
            .lean()
        : Promise.resolve([]),
      canReadDepts
        ? Department.find({ $or: [{ name: regex }, { description: regex }] })
            .select('name status')
            .limit(5)
            .lean()
        : Promise.resolve([]),
      ProjectDiscussion.find({
        projectId: { $in: authorizedProjectIds },
        $or: [{ title: regex }, { message: regex }],
      })
        .select('title message projectId')
        .limit(5)
        .lean(),
      Attachment.find({
        projectId: { $in: authorizedProjectIds },
        fileName: regex,
      })
        .select('fileName mimeType projectId')
        .limit(5)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        projects: projects.map((p) => ({
          id: p._id.toString(),
          label: `${p.projectCode} — ${p.name}`,
          subtitle: `${p.projectType} • ${p.status}`,
          link: `/projects/${p._id.toString()}`,
        })),
        tasks: tasks.map((t) => ({
          id: t._id.toString(),
          label: `${t.taskKey} — ${t.title}`,
          subtitle: `${t.priority} • ${t.status}`,
          link: `/tasks/${t._id.toString()}`,
        })),
        employees: employees.map((e) => ({
          id: e._id.toString(),
          label: `${e.fullName} (${e.employeeId})`,
          subtitle: e.designation,
          link: `/employees/${e._id.toString()}`,
        })),
        teams: teams.map((t) => ({
          id: t._id.toString(),
          label: t.name,
          subtitle: `Team • ${t.status}`,
          link: '/teams',
        })),
        departments: departments.map((d) => ({
          id: d._id.toString(),
          label: d.name,
          subtitle: `Department • ${d.status}`,
          link: '/admin/departments',
        })),
        discussions: discussions.map((d) => ({
          id: d._id.toString(),
          label: d.title || d.message.slice(0, 60),
          subtitle: 'Project Discussion',
          link: '/discussions',
        })),
        files: files.map((f) => ({
          id: f._id.toString(),
          label: f.fileName,
          subtitle: f.mimeType,
          link: '/files',
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
