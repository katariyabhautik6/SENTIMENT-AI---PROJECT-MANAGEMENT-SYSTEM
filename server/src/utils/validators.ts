import { z } from 'zod';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Employee ID or email is required'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid registered email address').toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid or missing password reset token'),
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const optionalEmailSchema = z
  .union([z.string().trim().email('Valid email address is required').toLowerCase(), z.literal('')])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const createUserSchema = z.object({
  employeeId: z
    .string()
    .trim()
    .max(24, 'Employee ID cannot exceed 24 characters')
    .toUpperCase()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: optionalEmailSchema,
  phone: z.string().trim().max(25).optional().default(''),
  profileImage: z.string().trim().max(500).optional().default(''),
  departmentId: z.string().trim().nullable().optional().default(null),
  primaryTeamId: z.string().trim().nullable().optional().default(null),
  designation: z.string().trim().min(2, 'Designation is required').max(80),
  roleId: z.string().trim().min(1, 'Role is required'),
  isLeadership: z.boolean().optional().default(false),
  employmentType: z.enum(['Full-Time', 'Intern', 'Contract']).optional().default('Full-Time'),
  joiningDate: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
  sendInvite: z.boolean().optional().default(false),
  temporaryPassword: strongPasswordSchema.optional(),
});

export const updateUserSchema = z.object({
  employeeId: z.string().trim().min(3).max(24).toUpperCase().optional(),
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z
    .union([z.string().trim().email().toLowerCase(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'string' && v.length > 0 ? v : v === '' || v === null ? null : undefined)),
  phone: z.string().trim().max(25).optional(),
  profileImage: z.string().trim().max(500).optional(),
  departmentId: z.string().trim().nullable().optional(),
  primaryTeamId: z.string().trim().nullable().optional(),
  designation: z.string().trim().min(2).max(80).optional(),
  roleId: z.string().trim().min(1).optional(),
  isLeadership: z.boolean().optional(),
  employmentType: z.enum(['Full-Time', 'Intern', 'Contract']).optional(),
  joiningDate: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.trim().length > 0 ? v.trim() : null)),
});

export const updateStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(40).toUpperCase(),
  description: z.string().trim().max(300).optional().default(''),
  permissions: z.array(z.string().trim()).min(1, 'Select at least one permission'),
});

export const updateRoleSchema = z.object({
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string().trim()).optional(),
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name is required').max(80),
  description: z.string().trim().max(300).optional().default(''),
  departmentHeadId: z.string().trim().nullable().optional().default(null),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
});

export const updateDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  departmentHeadId: z.string().trim().nullable().optional(),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name is required').max(80),
  description: z.string().trim().max(300).optional().default(''),
  departmentId: z.string().trim().min(1, 'Department is required'),
  teamLeadId: z.string().trim().nullable().optional().default(null),
  memberIds: z.array(z.string().trim()).optional().default([]),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
});

export const updateTeamSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  departmentId: z.string().trim().min(1).optional(),
  teamLeadId: z.string().trim().nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const addTeamMemberSchema = z.object({
  userId: z.string().trim().min(1, 'Employee is required'),
  setAsPrimaryTeam: z.boolean().optional().default(false),
});

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(3, 'Project name must be at least 3 characters').max(120),
    projectCode: z
      .string()
      .trim()
      .min(2, 'Project code is required')
      .max(24)
      .toUpperCase(),
    description: z.string().trim().max(2000).optional().default(''),
    projectType: z.enum([
      'Website Development',
      'Web Application',
      'AI/ML Project',
      'Mobile Application',
      'QA & Testing',
      'Custom Software',
    ]),
    clientName: z.string().trim().max(120).optional().default(''),
    priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
    status: z
      .enum(['Planning', 'Active', 'On Hold', 'In Review', 'Completed', 'Cancelled'])
      .default('Planning'),
    workflowStages: z.array(z.string().trim().min(1)).optional(),
    projectManagerId: z.string().trim().min(1, 'Project Manager is required'),
    teamLeadId: z.string().trim().nullable().optional().default(null),
    teamId: z.string().trim().nullable().optional().default(null),
    memberIds: z.array(z.string().trim()).optional().default([]),
    startDate: z.string().min(1, 'Start date is required'),
    deadline: z.string().min(1, 'Expected deadline is required'),
    visibility: z
      .enum(['Private', 'Team', 'Restricted', 'Company-wide'])
      .default('Team'),
    allowedUserIds: z.array(z.string().trim()).optional().default([]),
    allowedTeamIds: z.array(z.string().trim()).optional().default([]),
    templateId: z.string().trim().nullable().optional().default(null),
    seedChecklistTasks: z.boolean().optional().default(false),
  })
  .refine((d) => new Date(d.deadline) >= new Date(d.startDate), {
    message: 'Expected deadline must be on or after the start date',
    path: ['deadline'],
  });

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(3).max(120).optional(),
    projectCode: z.string().trim().min(2).max(24).toUpperCase().optional(),
    description: z.string().trim().max(2000).optional(),
    projectType: z
      .enum([
        'Website Development',
        'Web Application',
        'AI/ML Project',
        'Mobile Application',
        'QA & Testing',
        'Custom Software',
      ])
      .optional(),
    clientName: z.string().trim().max(120).optional(),
    priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional(),
    status: z
      .enum(['Planning', 'Active', 'On Hold', 'In Review', 'Completed', 'Cancelled'])
      .optional(),
    workflowStages: z.array(z.string().trim().min(1)).optional(),
    projectManagerId: z.string().trim().min(1).optional(),
    teamLeadId: z.string().trim().nullable().optional(),
    teamId: z.string().trim().nullable().optional(),
    startDate: z.string().optional(),
    deadline: z.string().optional(),
    visibility: z.enum(['Private', 'Team', 'Restricted', 'Company-wide']).optional(),
    allowedUserIds: z.array(z.string().trim()).optional(),
    allowedTeamIds: z.array(z.string().trim()).optional(),
  })
  .refine(
    (d) => !d.startDate || !d.deadline || new Date(d.deadline) >= new Date(d.startDate),
    {
      message: 'Deadline must be on or after the start date',
      path: ['deadline'],
    }
  );

export const updateProjectStatusSchema = z.object({
  status: z.enum(['Planning', 'Active', 'On Hold', 'In Review', 'Completed', 'Cancelled']),
});

export const addProjectMemberSchema = z.object({
  userId: z.string().trim().min(1, 'Employee is required'),
  projectRole: z
    .enum([
      'Project Manager',
      'Team Lead',
      'Developer',
      'Designer',
      'QA Tester',
      'AI/ML Engineer',
      'Observer',
    ])
    .default('Developer'),
});

export const updateProjectMemberSchema = z.object({
  projectRole: z.enum([
    'Project Manager',
    'Team Lead',
    'Developer',
    'Designer',
    'QA Tester',
    'AI/ML Engineer',
    'Observer',
  ]),
});

export const createProjectTemplateSchema = z.object({
  name: z.string().trim().min(2, 'Template name is required').max(100),
  projectType: z.enum([
    'Website Development',
    'Web Application',
    'AI/ML Project',
    'Mobile Application',
    'QA & Testing',
    'Custom Software',
  ]),
  description: z.string().trim().max(500).optional().default(''),
  workflowStages: z
    .array(z.string().trim().min(1))
    .min(2, 'Provide at least 2 workflow stages')
    .optional(),
  defaultPriority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
  checklist: z.array(z.string().trim().min(1)).optional().default([]),
  milestones: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        offsetDays: z.coerce.number().min(0).max(365).default(7),
      })
    )
    .optional()
    .default([]),
  isActive: z.boolean().optional().default(true),
});

export const updateProjectTemplateSchema = createProjectTemplateSchema.partial();

export const createProjectTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  status: z
    .enum(['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Completed', 'Cancelled'])
    .default('To Do'),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
  assigneeId: z.string().trim().nullable().optional().default(null),
  dueDate: z.string().nullable().optional().default(null),
  isMilestone: z.boolean().optional().default(false),
});

export const updateProjectTaskStatusSchema = z.object({
  status: z.enum([
    'Backlog',
    'To Do',
    'In Progress',
    'In Review',
    'Blocked',
    'Completed',
    'Cancelled',
  ]),
  order: z.number().optional(),
});

export const createProjectFileSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(200),
  fileType: z.string().trim().min(1, 'File type is required').max(60),
  sizeLabel: z.string().trim().max(40).optional().default('120 KB'),
  accessLevel: z.enum(['All Members', 'Managers Only', 'Restricted']).default('All Members'),
  notes: z.string().trim().max(300).optional().default(''),
});

export const createProjectDiscussionSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

// ==========================================
// PHASE 4 VALIDATORS
// ==========================================

const TASK_STATUS_ENUM = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
  'Cancelled',
] as const;

const TASK_TYPE_ENUM = [
  'Feature',
  'Bug',
  'Improvement',
  'Research',
  'QA',
  'Documentation',
] as const;

export const createFullTaskSchema = z
  .object({
    title: z.string().trim().min(2, 'Task title is required').max(160),
    description: z.string().trim().max(4000).optional().default(''),
    projectId: z.string().trim().min(1, 'Project is required'),
    taskType: z.enum(TASK_TYPE_ENUM).default('Feature'),
    assigneeId: z.string().trim().nullable().optional().default(null),
    collaboratorIds: z.array(z.string().trim()).optional().default([]),
    reviewerId: z.string().trim().nullable().optional().default(null),
    priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
    status: z.enum(TASK_STATUS_ENUM).default('To Do'),
    startDate: z.string().nullable().optional().default(null),
    dueDate: z.string().nullable().optional().default(null),
    estimatedHours: z.coerce.number().min(0).max(1000).optional().default(0),
    checklist: z
      .array(z.object({ title: z.string().trim().min(1), completed: z.boolean().default(false) }))
      .optional()
      .default([]),
    subtasks: z
      .array(
        z.object({
          title: z.string().trim().min(1),
          assigneeId: z.string().trim().nullable().optional().default(null),
        })
      )
      .optional()
      .default([]),
    tags: z.array(z.string().trim().min(1)).optional().default([]),
    isMilestone: z.boolean().optional().default(false),
  })
  .refine(
    (d) => !d.startDate || !d.dueDate || new Date(d.dueDate) >= new Date(d.startDate),
    {
      message: 'Due date must be on or after the start date',
      path: ['dueDate'],
    }
  );

export const updateFullTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(4000).optional(),
    taskType: z.enum(TASK_TYPE_ENUM).optional(),
    assigneeId: z.string().trim().nullable().optional(),
    collaboratorIds: z.array(z.string().trim()).optional(),
    reviewerId: z.string().trim().nullable().optional(),
    priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional(),
    startDate: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
    estimatedHours: z.coerce.number().min(0).max(1000).optional(),
    checklist: z
      .array(
        z.object({
          _id: z.string().optional(),
          title: z.string().trim().min(1),
          completed: z.boolean().default(false),
        })
      )
      .optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
    isMilestone: z.boolean().optional(),
  })
  .refine(
    (d) => !d.startDate || !d.dueDate || new Date(d.dueDate) >= new Date(d.startDate),
    {
      message: 'Due date must be on or after the start date',
      path: ['dueDate'],
    }
  );

export const transitionTaskStatusSchema = z.object({
  status: z.enum(TASK_STATUS_ENUM),
  reviewReason: z.string().trim().max(1000).optional(),
  order: z.number().optional(),
});

export const createTaskCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  mentions: z.array(z.string().trim()).optional().default([]),
});

export const createSubtaskSchema = z.object({
  title: z.string().trim().min(2, 'Subtask title is required').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  assigneeId: z.string().trim().nullable().optional().default(null),
  status: z.enum(['To Do', 'In Progress', 'Completed']).optional().default('To Do'),
});

export const updateSubtaskSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  assigneeId: z.string().trim().nullable().optional(),
  status: z.enum(['To Do', 'In Progress', 'Completed']).optional(),
});

export const createDwrSchema = z.object({
  reportDate: z.string().min(1, 'Report date is required'),
  projectId: z.string().trim().min(1, 'Project is required'),
  taskId: z.string().trim().nullable().optional().default(null),
  workCompleted: z.string().trim().min(5, 'Describe work completed today').max(4000),
  hoursWorked: z.coerce.number().min(0.25, 'Minimum 0.25 hours').max(24, 'Maximum 24 hours'),
  blockers: z.string().trim().max(2000).optional().default(''),
  nextDayPlan: z.string().trim().max(2000).optional().default(''),
  attachments: z.array(z.string().trim()).optional().default([]),
  submitImmediately: z.boolean().optional().default(false),
});

export const updateDwrSchema = z.object({
  reportDate: z.string().optional(),
  projectId: z.string().trim().optional(),
  taskId: z.string().trim().nullable().optional(),
  workCompleted: z.string().trim().min(5).max(4000).optional(),
  hoursWorked: z.coerce.number().min(0.25).max(24).optional(),
  blockers: z.string().trim().max(2000).optional(),
  nextDayPlan: z.string().trim().max(2000).optional(),
  attachments: z.array(z.string().trim()).optional(),
});

export const reviewDwrSchema = z
  .object({
    decision: z.enum(['Approved', 'Changes Requested']),
    reviewReason: z.string().trim().max(1000).optional().default(''),
  })
  .refine(
    (d) => d.decision !== 'Changes Requested' || d.reviewReason.trim().length >= 3,
    {
      message: 'Please provide a reason when requesting changes',
      path: ['reviewReason'],
    }
  );

export const startTimerSchema = z.object({
  projectId: z.string().trim().min(1, 'Project is required'),
  taskId: z.string().trim().min(1, 'Task is required'),
  description: z.string().trim().max(500).optional().default(''),
});

export const manualTimeEntrySchema = z
  .object({
    projectId: z.string().trim().min(1, 'Project is required'),
    taskId: z.string().trim().min(1, 'Task is required'),
    startTime: z.string().min(1, 'Start time is required'),
    endTime: z.string().min(1, 'End time is required'),
    description: z.string().trim().max(500).optional().default(''),
  })
  .refine((d) => new Date(d.endTime) > new Date(d.startTime), {
    message: 'End time must be after start time',
    path: ['endTime'],
  });
