import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ITeam extends Document {
  name: string;
  description: string;
  departmentId: Types.ObjectId;
  teamLeadId: Types.ObjectId | null;
  memberIds: Types.ObjectId[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<ITeam>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    teamLeadId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    memberIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

teamSchema.index({ memberIds: 1 });

export const Team = mongoose.model<ITeam>('Team', teamSchema);
