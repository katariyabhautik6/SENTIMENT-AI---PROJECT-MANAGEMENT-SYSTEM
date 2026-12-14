import mongoose, { Schema, type Document, type Types } from 'mongoose';

export const PROJECT_TYPES = [
  'Website Development',
  'Web Application',
  'AI/ML Project',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
] as const;

export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const PROJECT_STATUSES = [
  'Planning',
  'Active',
  'On Hold',
  'In Review',
  'Completed',
  'Cancelled',
] as const;

export const PROJECT_VISIBILITIES = [
  'Private',
  'Team',
  'Restricted',
  'Company-wide',
] as const;

export const DEFAULT_WORKFLOW_STAGES = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
] as const;

export type ProjectTypeValue = (typeof PROJECT_TYPES)[number];
export type ProjectPriorityValue = (typeof PROJECT_PRIORITIES)[number];
export type ProjectStatusValue = (typeof PROJECT_STATUSES)[number];
export type ProjectVisibilityValue = (typeof PROJECT_VISIBILITIES)[number];

export interface IProject extends Document {
  name: string;
  projectCode: string;
  description: string;
  projectType: ProjectTypeValue;
  clientName: string;
  priority: ProjectPriorityValue;
  status: ProjectStatusValue;
  workflowStages: string[];
  projectManagerId: Types.ObjectId;
  teamLeadId: Types.ObjectId | null;
  teamId: Types.ObjectId | null;
  memberIds: Types.ObjectId[];
  startDate: Date;
  deadline: Date;
  visibility: ProjectVisibilityValue;
  allowedUserIds: Types.ObjectId[];
  allowedTeamIds: Types.ObjectId[];
  templateId: Types.ObjectId | null;
  progress: number;
  isArchived: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    projectCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 24,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    projectType: {
      type: String,
      enum: PROJECT_TYPES,
      required: true,
    },
    clientName: {
      type: String,
      default: '',
      trim: true,
    },
    priority: {
      type: String,
      enum: PROJECT_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: PROJECT_STATUSES,
      default: 'Planning',
      index: true,
    },
    workflowStages: {
      type: [String],
      default: [...DEFAULT_WORKFLOW_STAGES],
    },
    projectManagerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    teamLeadId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
      index: true,
    },
    memberIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      index: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    deadline: {
      type: Date,
      required: true,
      index: true,
    },
    visibility: {
      type: String,
      enum: PROJECT_VISIBILITIES,
      default: 'Team',
      index: true,
    },
    allowedUserIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    allowedTeamIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Team' }],
      default: [],
    },
    templateId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectTemplate',
      default: null,
    },
    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

projectSchema.index({ name: 'text', projectCode: 'text', clientName: 'text' });

export const Project = mongoose.model<IProject>('Project', projectSchema);
