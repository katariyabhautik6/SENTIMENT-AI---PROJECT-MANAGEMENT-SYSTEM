import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type AnnouncementAudienceType = 'COMPANY' | 'DEPARTMENTS' | 'TEAMS' | 'USERS';
export type AnnouncementStatus = 'Draft' | 'Published' | 'Archived';

export interface IAnnouncement extends Document {
  title: string;
  description: string;
  createdBy: Types.ObjectId;
  targetAudienceType: AnnouncementAudienceType;
  targetDepartmentIds: Types.ObjectId[];
  targetTeamIds: Types.ObjectId[];
  targetUserIds: Types.ObjectId[];
  publishedDate: Date | null;
  expiryDate: Date | null;
  status: AnnouncementStatus;
  readByUserIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetAudienceType: {
      type: String,
      enum: ['COMPANY', 'DEPARTMENTS', 'TEAMS', 'USERS'],
      default: 'COMPANY',
      index: true,
    },
    targetDepartmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    targetTeamIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Team' }], default: [] },
    targetUserIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    publishedDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null, index: true },
    status: {
      type: String,
      enum: ['Draft', 'Published', 'Archived'],
      default: 'Draft',
      index: true,
    },
    readByUserIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  },
  { timestamps: true }
);

export const Announcement = mongoose.model<IAnnouncement>('Announcement', announcementSchema);
