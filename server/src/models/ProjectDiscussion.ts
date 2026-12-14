import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IProjectDiscussion extends Document {
  projectId: Types.ObjectId;
  authorId: Types.ObjectId;
  title: string;
  message: string;
  parentDiscussionId: Types.ObjectId | null;
  mentions: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const projectDiscussionSchema = new Schema<IProjectDiscussion>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      default: '',
      trim: true,
      maxlength: 180,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    parentDiscussionId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectDiscussion',
      default: null,
      index: true,
    },
    mentions: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
  },
  { timestamps: true }
);

projectDiscussionSchema.index({ title: 'text', message: 'text' });

export const ProjectDiscussion = mongoose.model<IProjectDiscussion>(
  'ProjectDiscussion',
  projectDiscussionSchema
);
