import type { NextFunction, Request, Response } from 'express';
import type { RoleName } from '../database/types.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export function hasPermission(userPermissions: string[], required: string): boolean {
  if (userPermissions.includes('*')) return true;
  if (userPermissions.includes(required)) return true;
  const [mod] = required.split(':');
  return userPermissions.includes(`${mod}:*`);
}

export function requirePermissions(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized());
      return;
    }

    const allowed = permissions.some((p) => hasPermission(req.user!.permissions, p));
    if (!allowed) {
      next(forbidden(`Missing required permission: ${permissions.join(' or ')}`));
      return;
    }
    next();
  };
}

export function requireRoles(...roles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized());
      return;
    }
    if (req.user.roles.includes('ADMINISTRATOR')) {
      next();
      return;
    }
    const matched = req.user.roles.some((r) => roles.includes(r));
    if (!matched) {
      next(forbidden(`Role restricted to: ${roles.join(', ')}`));
      return;
    }
    next();
  };
}

export function assertWarehouseAccess(req: Request, warehouseId: string): void {
  if (!req.user) throw unauthorized();
  if (req.user.roles.includes('ADMINISTRATOR')) return;
  if (!req.user.warehouseIds.includes(warehouseId)) {
    throw forbidden(`User lacks access scope for warehouse ${warehouseId}`);
  }
}

export function assertPlantAccess(req: Request, plantId: string): void {
  if (!req.user) throw unauthorized();
  if (req.user.roles.includes('ADMINISTRATOR')) return;
  if (!req.user.plantIds.includes(plantId)) {
    throw forbidden(`User lacks access scope for plant ${plantId}`);
  }
}

export function assertSupplierScope(req: Request, supplierId: string): void {
  if (!req.user) throw unauthorized();
  if (req.user.roles.includes('SUPPLIER') && req.user.supplierId !== supplierId) {
    throw forbidden('Suppliers may only access their own records');
  }
}

export function assertDepartmentScope(req: Request, departmentId?: string | null): void {
  if (!req.user) throw unauthorized();
  if (req.user.roles.includes('ADMINISTRATOR') || !departmentId || !req.user.departmentId) return;
  if (req.user.departmentId !== departmentId) {
    throw forbidden(`User lacks access scope for department ${departmentId}`);
  }
}
