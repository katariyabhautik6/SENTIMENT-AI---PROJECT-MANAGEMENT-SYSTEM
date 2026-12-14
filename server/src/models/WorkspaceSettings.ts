import mongoose, { Schema, type Document } from 'mongoose';

export interface IWorkspaceSettings extends Document {
  key: string;
  companyName: string;
  companyLogo: string;
  projectDefaults: {
    defaultVisibility: 'Private' | 'Team' | 'Restricted' | 'Company-wide';
    defaultPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
  };
  taskDefaults: {
    defaultPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
    requireReviewForCompletion: boolean;
  };
  notificationDefaults: {
    realtimeSocketEnabled: boolean;
    dueSoonHoursWindow: number;
  };
  securityConfig: {
    sessionAccessMinutes: number;
    maxUploadMb: number;
    enforceStrictOriginCheck: boolean;
  };
  updatedAt: Date;
}

const workspaceSettingsSchema = new Schema<IWorkspaceSettings>(
  {
    key: { type: String, default: 'default', unique: true },
    companyName: { type: String, default: 'SENTIMENT AI', trim: true, maxlength: 100 },
    companyLogo: { type: String, default: '', trim: true },
    projectDefaults: {
      defaultVisibility: {
        type: String,
        enum: ['Private', 'Team', 'Restricted', 'Company-wide'],
        default: 'Team',
      },
      defaultPriority: {
        type: String,
        enum: ['Low', 'Medium', 'High', 'Urgent'],
        default: 'Medium',
      },
    },
    taskDefaults: {
      defaultPriority: {
        type: String,
        enum: ['Low', 'Medium', 'High', 'Urgent'],
        default: 'Medium',
      },
      requireReviewForCompletion: { type: Boolean, default: true },
    },
    notificationDefaults: {
      realtimeSocketEnabled: { type: Boolean, default: true },
      dueSoonHoursWindow: { type: Number, default: 48, min: 1, max: 168 },
    },
    securityConfig: {
      sessionAccessMinutes: { type: Number, default: 15, min: 5, max: 120 },
      maxUploadMb: { type: Number, default: 10, min: 1, max: 50 },
      enforceStrictOriginCheck: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export const WorkspaceSettings = mongoose.model<IWorkspaceSettings>(
  'WorkspaceSettings',
  workspaceSettingsSchema
);
