export interface RoleSummary {
  id: string;
  name: string;
  description?: string;
  permissions: string[];
  isSystemRole?: boolean;
  userCount?: number;
}

export interface DepartmentSummary {
  id: string;
  name: string;
  description?: string;
  departmentHead?: {
    id: string;
    fullName: string;
    employeeId: string;
    designation: string;
  } | null;
  employeeCount?: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: string;
}

export interface TeamMemberSummary {
  id: string;
  fullName: string;
  employeeId: string;
  designation: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface TeamSummary {
  id: string;
  name: string;
  description?: string;
  department: { id: string; name: string } | null;
  teamLead: {
    id: string;
    fullName: string;
    employeeId: string;
    designation: string;
  } | null;
  members: TeamMemberSummary[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: string;
}

export interface EmployeeUser {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  phone: string;
  profileImage: string;
  designation: string;
  isLeadership?: boolean;
  employmentType?: 'Full-Time' | 'Intern' | 'Contract';
  status: 'ACTIVE' | 'INACTIVE';
  joiningDate: string | null;
  accountActivated?: boolean;
  mustChangePassword?: boolean;
  role: { id: string; name: string; permissions?: string[] } | null;
  department: { id: string; name: string } | null;
  primaryTeam: { id: string; name: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthUser extends EmployeeUser {
  role: {
    id: string;
    name: string;
    permissions: string[];
  };
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  timestamp: string;
  actor: {
    id: string;
    fullName: string;
    employeeId: string;
  } | null;
}
