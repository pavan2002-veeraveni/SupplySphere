export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INSUFFICIENT_AVAILABLE_STOCK'
  | 'INVALID_STATE_TRANSITION'
  | 'APPROVAL_LIMIT_EXCEEDED'
  | 'QUALITY_HOLD_BLOCKED'
  | 'CIRCULAR_BOM_DEPENDENCY'
  | 'TOKEN_REUSE_DETECTED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details: unknown[];

  constructor(statusCode: number, code: ErrorCode, message: string, details: unknown[] = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details: unknown[] = [], code: ErrorCode = 'VALIDATION_ERROR') =>
  new AppError(400, code, message, details);

export const unauthorized = (message = 'Authentication required', code: ErrorCode = 'UNAUTHORIZED') =>
  new AppError(401, code, message);

export const forbidden = (message = 'Insufficient permissions', code: ErrorCode = 'FORBIDDEN') =>
  new AppError(403, code, message);

export const notFound = (resource: string) =>
  new AppError(404, 'NOT_FOUND', `${resource} not found`);

export const conflict = (message: string, code: ErrorCode = 'CONFLICT', details: unknown[] = []) =>
  new AppError(409, code, message, details);
