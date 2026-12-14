import mongoose, { Schema, type Document, type Types } from 'mongoose';

export const DAILY_REPORT_STATUSES = [
  'Draft',
  'Submitted',
  'Under Review',
  'Approved',
  'Changes Requested',
] as const;

export type DailyReportStatus = (typeof DAILY_REPORT_STATUSES)[number];

export interface IDailyReport extends Document {
  employeeId: Types.ObjectId;
  reportDate: Date;
  projectId: Types.ObjectId;
  taskId: Types.ObjectId | null;
  workCompleted: string;
  hoursWorked: number;
  blockers: string;
  nextDayPlan: string;
  attachments: Types.ObjectId[];
  status: DailyReportStatus;
  reviewerId: Types.ObjectId | null;
  reviewReason: string;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const dailyReportSchema = new Schema<IDailyReport>(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reportDate: {
      type: Date,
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
      default: null,
    },
    workCompleted: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    hoursWorked: {
      type: Number,
      required: true,
      min: 0.25,
      max: 24,
    },
    blockers: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    nextDayPlan: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    attachments: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Attachment' }],
      default: [],
    },
    status: {
      type: String,
      enum: DAILY_REPORT_STATUSES,
      default: 'Draft',
      index: true,
    },
    reviewerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewReason: {
      type: String,
      default: '',
      trim: true,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

dailyReportSchema.index({ employeeId: 1, reportDate: -1 });

export const DailyReport = mongoose.model<IDailyReport>('DailyReport', dailyReportSchema);
