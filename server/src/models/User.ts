import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type AccountStatus = 'ACTIVE' | 'INACTIVE';
export type EmploymentType = 'Full-Time' | 'Intern' | 'Contract';

export interface INotificationPreferences {
  inApp: boolean;
  taskAlerts: boolean;
  dwrAlerts: boolean;
  announcementAlerts: boolean;
  discussionAlerts: boolean;
}

export interface IUser extends Document {
  employeeId: string;
  fullName: string;
  email?: string;
  passwordHash: string | null;
  phone: string;
  profileImage: string;
  departmentId: Types.ObjectId | null;
  primaryTeamId: Types.ObjectId | null;
  designation: string;
  roleId: Types.ObjectId;
  isLeadership: boolean;
  employmentType: EmploymentType;
  status: AccountStatus;
  joiningDate: Date | null;
  mustChangePassword: boolean;
  themePreference: 'light' | 'dark';
  notificationPreferences: INotificationPreferences;
  refreshTokenHash: string | null;
  resetPasswordTokenHash: string | null;
  resetPasswordExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    employeeId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      default: undefined,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    profileImage: {
      type: String,
      default: '',
      trim: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    primaryTeamId: {
      type: Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
      index: true,
    },
    designation: {
      type: String,
      required: true,
      trim: true,
    },
    roleId: {
      type: Schema.Types.ObjectId,
      ref: 'Role',
      required: true,
      index: true,
    },
    isLeadership: {
      type: Boolean,
      default: false,
      index: true,
    },
    employmentType: {
      type: String,
      enum: ['Full-Time', 'Intern', 'Contract'],
      default: 'Full-Time',
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
    joiningDate: {
      type: Date,
      default: null,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    themePreference: {
      type: String,
      enum: ['light', 'dark'],
      default: 'light',
    },
    notificationPreferences: {
      inApp: { type: Boolean, default: true },
      taskAlerts: { type: Boolean, default: true },
      dwrAlerts: { type: Boolean, default: true },
      announcementAlerts: { type: Boolean, default: true },
      discussionAlerts: { type: Boolean, default: true },
    },
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } }
);
userSchema.index({ fullName: 'text', email: 'text', employeeId: 'text', designation: 'text' });

export const User = mongoose.model<IUser>('User', userSchema);
