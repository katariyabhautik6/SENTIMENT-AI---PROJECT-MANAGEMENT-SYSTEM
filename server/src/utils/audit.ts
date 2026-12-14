import type { Types } from 'mongoose';
import { AuditLog, type IAuditLog } from '../models/AuditLog.js';

const SENSITIVE_KEY_PATTERN = /(password|token|secret|hash|cookie|authorization)/i;

function sanitizeMetadata(input: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      result[key] = sanitizeMetadata(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export interface AuditInput {
  actorUserId?: string | Types.ObjectId | null;
  action: string;
  entityType: IAuditLog['entityType'];
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditEvent(input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: sanitizeMetadata(input.metadata ?? {}),
      timestamp: new Date(),
    });
  } catch (err) {
    // Audit logging must never leak secrets or crash primary business flow silently without trace
    console.error('[AuditLog] Failed to persist audit entry:', (err as Error).message);
  }
}
