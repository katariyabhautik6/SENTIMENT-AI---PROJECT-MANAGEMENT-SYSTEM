import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { PROJECT_PRIORITIES, type ProjectPriorityValue } from './Project.js';

export const TASK_BOARD_STATUSES = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
  'Cancelled',
] as const;

export const TASK_TYPES = [
  'Feature',
  'Bug',
  'Improvement',
  'Research',
  'QA',
  'Documentation',
] as const;

export type TaskBoardStatus = (typeof TASK_BOARD_STATUSES)[number];
export type TaskTypeValue = (typeof TASK_TYPES)[number];

export interface IChecklistItem {
  _id?: Types.ObjectId;
  title: string;
  completed: boolean;
  completedAt?: Date | null;
}

export interface IProjectTask extends Document {
  projectId: Types.ObjectId;
  taskKey: string;
  taskType: TaskTypeValue;
  title: string;
  description: string;
  status: TaskBoardStatus;
  priority: ProjectPriorityValue;
  assigneeId: Types.ObjectId | null;
  collaboratorIds: Types.ObjectId[];
  reviewerId: Types.ObjectId | null;
  reviewFeedback: string;
  startDate: Date | null;
  dueDate: Date | null;
  estimatedHours: number;
  actualHours: number;
  checklist: IChecklistItem[];
  subtaskIds: Types.ObjectId[];
  tags: string[];
  isMilestone: boolean;
  order: number;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const checklistItemSchema = new Schema<IChecklistItem>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  },
  { _id: true }
);

const projectTaskSchema = new Schema<IProjectTask>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    taskKey: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    taskType: {
      type: String,
      enum: TASK_TYPES,
      default: 'Feature',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: TASK_BOARD_STATUSES,
      default: 'To Do',
      index: true,
    },
    priority: {
      type: String,
      enum: PROJECT_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    assigneeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    collaboratorIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    reviewerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewFeedback: {
      type: String,
      default: '',
      trim: true,
    },
    startDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
      index: true,
    },
    estimatedHours: {
      type: Number,
      min: 0,
      default: 0,
    },
    actualHours: {
      type: Number,
      min: 0,
      default: 0,
    },
    checklist: {
      type: [checklistItemSchema],
      default: [],
    },
    subtaskIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Subtask' }],
      default: [],
    },
    tags: {
      type: [String],
      default: [],
    },
    isMilestone: {
      type: Boolean,
      default: false,
    },
    order: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

projectTaskSchema.index({ projectId: 1, taskKey: 1 }, { unique: true });
projectTaskSchema.index({ taskKey: 1 });
projectTaskSchema.index({ title: 'text', taskKey: 'text', tags: 'text' });

export const ProjectTask = mongoose.model<IProjectTask>('ProjectTask', projectTaskSchema);
