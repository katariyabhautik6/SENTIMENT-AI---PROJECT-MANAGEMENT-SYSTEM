import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IAuditLog extends Document {
  actorUserId: Types.ObjectId | null;
  action: string;
  entityType: 'AUTH' | 'USER' | 'ROLE' | 'DEPARTMENT' | 'TEAM' | 'PROJECT';
  entityId: string | null;
  metadata: Record<string, unknown>;
  timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    entityType: {
      type: String,
      enum: ['AUTH', 'USER', 'ROLE', 'DEPARTMENT', 'TEAM', 'PROJECT'],
      required: true,
      index: true,
    },
    entityId: {
      type: String,
      default: null,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
