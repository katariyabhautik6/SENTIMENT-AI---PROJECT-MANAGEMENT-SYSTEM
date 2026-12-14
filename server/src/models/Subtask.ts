import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type SubtaskStatus = 'To Do' | 'In Progress' | 'Completed';

export interface ISubtask extends Document {
  parentTaskId: Types.ObjectId;
  projectId: Types.ObjectId;
  title: string;
  description: string;
  assigneeId: Types.ObjectId | null;
  status: SubtaskStatus;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const subtaskSchema = new Schema<ISubtask>(
  {
    parentTaskId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectTask',
      required: true,
      index: true,
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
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
    assigneeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: ['To Do', 'In Progress', 'Completed'],
      default: 'To Do',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

export const Subtask = mongoose.model<ISubtask>('Subtask', subtaskSchema);
