import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IProjectFile extends Document {
  projectId: Types.ObjectId;
  fileName: string;
  fileType: string;
  sizeLabel: string;
  accessLevel: 'All Members' | 'Managers Only' | 'Restricted';
  uploadedBy: Types.ObjectId;
  notes: string;
  createdAt: Date;
}

const projectFileSchema = new Schema<IProjectFile>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    fileType: {
      type: String,
      required: true,
      trim: true,
    },
    sizeLabel: {
      type: String,
      default: '—',
    },
    accessLevel: {
      type: String,
      enum: ['All Members', 'Managers Only', 'Restricted'],
      default: 'All Members',
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

export const ProjectFile = mongoose.model<IProjectFile>('ProjectFile', projectFileSchema);
