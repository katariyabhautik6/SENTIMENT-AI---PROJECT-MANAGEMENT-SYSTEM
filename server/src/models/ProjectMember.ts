import mongoose, { Schema, type Document, type Types } from 'mongoose';

export const PROJECT_MEMBER_ROLES = [
  'Project Manager',
  'Team Lead',
  'Developer',
  'Designer',
  'QA Tester',
  'AI/ML Engineer',
  'Observer',
] as const;

export type ProjectMemberRole = (typeof PROJECT_MEMBER_ROLES)[number];

export interface IProjectMember extends Document {
  projectId: Types.ObjectId;
  userId: Types.ObjectId;
  projectRole: ProjectMemberRole;
  addedBy: Types.ObjectId;
  joinedAt: Date;
  status: 'ACTIVE' | 'REMOVED';
}

const projectMemberSchema = new Schema<IProjectMember>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectRole: {
      type: String,
      enum: PROJECT_MEMBER_ROLES,
      default: 'Developer',
    },
    addedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'REMOVED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  { timestamps: true }
);

projectMemberSchema.index({ projectId: 1, userId: 1 }, { unique: true });

export const ProjectMember = mongoose.model<IProjectMember>(
  'ProjectMember',
  projectMemberSchema
);
