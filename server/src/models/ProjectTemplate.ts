import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  DEFAULT_WORKFLOW_STAGES,
  PROJECT_PRIORITIES,
  PROJECT_TYPES,
  type ProjectPriorityValue,
  type ProjectTypeValue,
} from './Project.js';

export interface ITemplateMilestone {
  title: string;
  offsetDays: number;
}

export interface IProjectTemplate extends Document {
  name: string;
  projectType: ProjectTypeValue;
  description: string;
  workflowStages: string[];
  defaultPriority: ProjectPriorityValue;
  checklist: string[];
  milestones: ITemplateMilestone[];
  createdBy: Types.ObjectId | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const projectTemplateSchema = new Schema<IProjectTemplate>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    projectType: {
      type: String,
      enum: PROJECT_TYPES,
      required: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    workflowStages: {
      type: [String],
      default: [...DEFAULT_WORKFLOW_STAGES],
    },
    defaultPriority: {
      type: String,
      enum: PROJECT_PRIORITIES,
      default: 'Medium',
    },
    checklist: {
      type: [String],
      default: [],
    },
    milestones: {
      type: [
        {
          title: { type: String, required: true, trim: true },
          offsetDays: { type: Number, default: 7 },
        },
      ],
      default: [],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

export const ProjectTemplate = mongoose.model<IProjectTemplate>(
  'ProjectTemplate',
  projectTemplateSchema
);
