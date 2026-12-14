import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IProjectActivity extends Document {
  projectId: Types.ObjectId;
  actorId: Types.ObjectId | null;
  action: string;
  entityType: 'PROJECT' | 'MEMBER' | 'TASK' | 'FILE' | 'DISCUSSION';
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const projectActivitySchema = new Schema<IProjectActivity>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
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
    entityType: {
      type: String,
      enum: ['PROJECT', 'MEMBER', 'TASK', 'FILE', 'DISCUSSION'],
      required: true,
    },
    entityId: {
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

export const ProjectActivity = mongoose.model<IProjectActivity>(
  'ProjectActivity',
  projectActivitySchema
);
