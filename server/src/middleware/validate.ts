import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError, type ZodTypeAny } from 'zod';

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        success: false,
        message: firstIssue?.message ?? 'Invalid request payload',
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: err.issues[0]?.message ?? 'Validation error',
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      success: false,
      message: 'Invalid identifier format.',
    });
    return;
  }

  const mongoErr = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (mongoErr?.code === 11000) {
    const dupField = Object.keys(mongoErr.keyPattern ?? {})[0] ?? 'field';
    const friendlyField =
      dupField === 'employeeId'
        ? 'Employee ID'
        : dupField === 'email'
        ? 'Email address'
        : dupField;
    res.status(409).json({
      success: false,
      message: `${friendlyField} already exists. Duplicate values are not allowed.`,
    });
    return;
  }

  console.error('[API Error]', err);
  res.status(500).json({
    success: false,
    message: 'An unexpected server error occurred.',
  });
}
