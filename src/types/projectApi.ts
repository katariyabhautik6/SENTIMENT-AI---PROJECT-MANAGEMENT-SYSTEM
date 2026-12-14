export type ProjectTypeApi =
  | 'Website Development'
  | 'Web Application'
  | 'AI/ML Project'
  | 'Mobile Application'
  | 'QA & Testing'
  | 'Custom Software';

export type ProjectPriorityApi = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ProjectStatusApi =
  | 'Planning'
  | 'Active'
  | 'On Hold'
  | 'In Review'
  | 'Completed'
  | 'Cancelled';

export type ProjectVisibilityApi = 'Private' | 'Team' | 'Restricted' | 'Company-wide';

export type ProjectMemberRoleApi =
  | 'Project Manager'
  | 'Team Lead'
  | 'Developer'
  | 'Designer'
  | 'QA Tester'
  | 'AI/ML Engineer'
  | 'Observer';

export type TaskBoardStatusApi =
  | 'Backlog'
  | 'To Do'
  | 'In Progress'
  | 'In Review'
  | 'Blocked'
  | 'Completed'
  | 'Cancelled';

export interface UserMini {
  id: string;
  fullName: string;
  employeeId: string;
  designation?: string;
  profileImage?: string;
}

export interface ProjectApi {
  id: string;
  name: string;
  projectCode: string;
  description: string;
  projectType: ProjectTypeApi;
  clientName: string;
  priority: ProjectPriorityApi;
  status: ProjectStatusApi;
  workflowStages: string[];
  projectManager: UserMini | null;
  teamLead: UserMini | null;
  team: { id: string; name: string } | null;
  members: UserMini[];
  memberCount: number;
  startDate: string;
  deadline: string;
  visibility: ProjectVisibilityApi;
  allowedUserIds: string[];
  allowedTeamIds: string[];
  templateId: string | null;
  progress: number;
  isArchived: boolean;
  taskStats: { total: number; completed: number };
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMemberApi {
  id: string;
  userId: string;
  fullName: string;
  employeeId: string;
  email: string;
  designation: string;
  profileImage: string;
  companyRole: string;
  projectRole: ProjectMemberRoleApi;
  joinedAt: string;
}

export interface ProjectTemplateApi {
  id: string;
  name: string;
  projectType: ProjectTypeApi;
  description: string;
  workflowStages: string[];
  defaultPriority: ProjectPriorityApi;
  checklist: string[];
  milestones: { title: string; offsetDays: number }[];
  isActive: boolean;
  createdAt: string;
}

export interface ProjectTaskApi {
  id: string;
  taskKey: string;
  title: string;
  description: string;
  status: TaskBoardStatusApi;
  priority: ProjectPriorityApi;
  assignee: UserMini | null;
  dueDate: string | null;
  isMilestone: boolean;
  order: number;
  createdAt: string;
}

export interface ProjectActivityApi {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  actor: UserMini | null;
  createdAt: string;
}

export interface ProjectTimelineItemApi {
  id: string;
  kind: 'start' | 'milestone' | 'task' | 'deadline';
  taskKey?: string;
  title: string;
  date: string;
  status: string;
  priority: ProjectPriorityApi;
  assignee: UserMini | null;
}

export interface ProjectFileApi {
  id: string;
  fileName: string;
  fileType: string;
  sizeLabel: string;
  accessLevel: 'All Members' | 'Managers Only' | 'Restricted';
  notes: string;
  uploadedBy: UserMini | null;
  createdAt: string;
}

export interface ProjectDiscussionApi {
  id: string;
  message: string;
  author: UserMini | null;
  createdAt: string;
}
