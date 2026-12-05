import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { dbStore } from '../database/store.js';
import type { RoleName } from '../database/types.js';
import { unauthorized } from '../utils/errors.js';

export interface AuthUser {
  userId: string;
  organizationId: string;
  email: string;
  roles: RoleName[];
  permissions: string[];
  plantIds: string[];
  warehouseIds: string[];
  departmentId?: string | null;
  supplierId?: string | null;
  approvalLimit: number;
  tokenVersion: number;
}

export function authenticationMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(unauthorized('Missing or malformed Authorization header'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      sub: string;
      tokenVersion: number;
    };

    const user = dbStore.data.users.find((u) => u.id === decoded.sub && u.isActive);
    if (!user || user.tokenVersion !== decoded.tokenVersion) {
      next(unauthorized('Session expired or revoked'));
      return;
    }

    req.user = {
      userId: user.id,
      organizationId: user.organizationId,
      email: user.email,
      roles: user.roles,
      permissions: user.permissions,
      plantIds: user.plantIds,
      warehouseIds: user.warehouseIds,
      departmentId: user.departmentId ?? null,
      supplierId: user.supplierId ?? null,
      approvalLimit: user.approvalLimit,
      tokenVersion: user.tokenVersion,
    };
    next();
  } catch {
    next(unauthorized('Invalid or expired access token'));
  }
}
