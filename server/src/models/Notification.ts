import mongoose, { Schema, type Document, type Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'PROJECT_CREATED',
  'ADDED_TO_PROJECT',
  'REMOVED_FROM_PROJECT',
  'PROJECT_UPDATED',
  'PROJECT_DEADLINE_CHANGED',
  'TASK_ASSIGNED',
  'TASK_REASSIGNED',
  'TASK_DUE_SOON',
  'TASK_OVERDUE',
  'TASK_SUBMITTED_REVIEW',
  'TASK_APPROVED',
  'TASK_REJECTED',
  'TASK_COMPLETED',
  'DWR_SUBMITTED',
  'DWR_APPROVED',
  'DWR_CHANGES_REQUESTED',
  'TEAM_ADDED',
  'TEAM_REMOVED',
  'TEAM_UPDATED',
  'NEW_DISCUSSION',
  'NEW_COMMENT',
  'MENTIONED_IN_COMMENT',
  'NEW_ANNOUNCEMENT',
  'SYSTEM',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification extends Document {
  recipientId: Types.ObjectId;
  actorId: Types.ObjectId | null;
  type: NotificationType;
  category: 'PROJECT' | 'TASK' | 'DWR' | 'TEAM' | 'COMMUNICATION' | 'SYSTEM';
  title: string;
  message: string;
  entityType: 'TASK' | 'PROJECT' | 'DWR' | 'TEAM' | 'COMMUNICATION' | 'SYSTEM';
  entityId: string | null;
  link: string;
  read: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    category: {
      type: String,
      enum: ['PROJECT', 'TASK', 'DWR', 'TEAM', 'COMMUNICATION', 'SYSTEM'],
      default: 'SYSTEM',
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    entityType: {
      type: String,
      enum: ['TASK', 'PROJECT', 'DWR', 'TEAM', 'COMMUNICATION', 'SYSTEM'],
      default: 'SYSTEM',
    },
    entityId: {
      type: String,
      default: null,
    },
    link: {
      type: String,
      default: '/',
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { versionKey: false }
);

notificationSchema.index({ recipientId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, category: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);
