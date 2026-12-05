import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { sendError } from '../utils/response.js';

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Response {
  if (err instanceof AppError) {
    return sendError(req, res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(
      req,
      res,
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    );
  }

  logger.error({ err, requestId: req.requestId, path: req.originalUrl }, 'Unhandled server error');
  return sendError(req, res, 500, 'INTERNAL_ERROR', 'An unexpected internal error occurred');
}
