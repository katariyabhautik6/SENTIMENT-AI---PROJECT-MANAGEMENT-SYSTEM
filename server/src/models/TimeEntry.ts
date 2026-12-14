import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type TimeEntryStatus = 'RUNNING' | 'PAUSED' | 'COMPLETED';

export interface ITimeEntry extends Document {
  employeeId: Types.ObjectId;
  projectId: Types.ObjectId;
  taskId: Types.ObjectId;
  startTime: Date;
  lastResumedAt: Date | null;
  endTime: Date | null;
  durationSeconds: number;
  accumulatedSeconds: number;
  description: string;
  entryType: 'timer' | 'manual';
  status: TimeEntryStatus;
  createdAt: Date;
  updatedAt: Date;
}

const timeEntrySchema = new Schema<ITimeEntry>(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectTask',
      required: true,
      index: true,
    },
    startTime: {
      type: Date,
      required: true,
      index: true,
    },
    lastResumedAt: {
      type: Date,
      default: null,
    },
    endTime: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      min: 0,
      default: 0,
    },
    accumulatedSeconds: {
      type: Number,
      min: 0,
      default: 0,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    entryType: {
      type: String,
      enum: ['timer', 'manual'],
      default: 'timer',
    },
    status: {
      type: String,
      enum: ['RUNNING', 'PAUSED', 'COMPLETED'],
      default: 'RUNNING',
      index: true,
    },
  },
  { timestamps: true }
);

timeEntrySchema.index({ employeeId: 1, status: 1 });

export const TimeEntry = mongoose.model<ITimeEntry>('TimeEntry', timeEntrySchema);
