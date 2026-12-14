import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IAttachment extends Document {
  fileName: string;
  mimeType: string;
  fileSize: number;
  storageKey: string;
  uploadedBy: Types.ObjectId;
  projectId: Types.ObjectId;
  taskId: Types.ObjectId | null;
  reportId: Types.ObjectId | null;
  createdAt: Date;
}

const attachmentSchema = new Schema<IAttachment>(
  {
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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
      default: null,
      index: true,
    },
    reportId: {
      type: Schema.Types.ObjectId,
      ref: 'DailyReport',
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

export const Attachment = mongoose.model<IAttachment>('Attachment', attachmentSchema);
