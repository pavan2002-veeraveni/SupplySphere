import type { Request, Response } from 'express';

export interface ApiMeta {
  requestId: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  message = 'Operation completed successfully',
  statusCode = 200,
  pagination?: ApiMeta['pagination'],
) {
  const meta: ApiMeta = {
    requestId: req.requestId || 'unknown',
    ...(pagination ? { pagination } : {}),
  };

  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta,
  });
}

export function sendError(
  req: Request,
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details: unknown[] = [],
) {
  return res.status(statusCode).json({
    success: false,
    message,
    error: {
      code,
      details,
    },
    meta: {
      requestId: req.requestId || 'unknown',
    },
  });
}
