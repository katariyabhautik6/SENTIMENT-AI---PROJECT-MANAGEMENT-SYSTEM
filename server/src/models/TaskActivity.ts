import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ITaskActivity extends Document {
  taskId: Types.ObjectId;
  actorId: Types.ObjectId | null;
  action: string;
  oldValue: string | null;
  newValue: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const taskActivitySchema = new Schema<ITaskActivity>(
  {
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectTask',
      required: true,
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    oldValue: {
      type: String,
      default: null,
    },
    newValue: {
      type: String,
      default: null,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { versionKey: false }
);

export const TaskActivity = mongoose.model<ITaskActivity>('TaskActivity', taskActivitySchema);
