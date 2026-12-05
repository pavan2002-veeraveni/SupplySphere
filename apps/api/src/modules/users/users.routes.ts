import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { ROLE_PERMISSIONS } from '../../database/seed-data.js';
import type { RoleName } from '../../database/types.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requireRoles } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { conflict, notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const usersRouter = Router();
usersRouter.use(authenticationMiddleware);

const roleEnum = z.enum([
  'PROCUREMENT_OFFICER',
  'SUPPLIER',
  'WAREHOUSE_OPERATOR',
  'PRODUCTION_PLANNER',
  'QUALITY_INSPECTOR',
  'FINANCE_OFFICER',
  'ADMINISTRATOR',
]);

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  roles: z.array(roleEnum).min(1),
  plantIds: z.array(z.string()).default([]),
  warehouseIds: z.array(z.string()).default([]),
  supplierId: z.string().nullable().optional(),
  approvalLimit: z.number().nonnegative().default(0),
});

const updatePermissionsSchema = z.object({
  roles: z.array(roleEnum).min(1).optional(),
  plantIds: z.array(z.string()).optional(),
  warehouseIds: z.array(z.string()).optional(),
  approvalLimit: z.number().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

usersRouter.get('/', requireRoles('ADMINISTRATOR'), (req, res) => {
  const users = dbStore.data.users
    .filter((u) => u.organizationId === req.user!.organizationId)
    .map(({ passwordHash: _ph, ...safe }) => safe);
  sendSuccess(req, res, users, 'Users retrieved');
});

usersRouter.get('/roles', (_req, res) => {
  const roles = Object.entries(ROLE_PERMISSIONS).map(([name, permissions]) => ({ name, permissions }));
  sendSuccess(_req, res, roles, 'Roles and permissions matrix retrieved');
});

usersRouter.post('/', requireRoles('ADMINISTRATOR'), validateRequest({ body: createUserSchema }), async (req, res, next) => {
  try {
    const passwordHash = await bcrypt.hash(req.body.password, 10);
    const created = await dbStore.withTransaction(['users:create'], (db) => {
      const exists = db.users.some((u) => u.email.toLowerCase() === req.body.email.toLowerCase());
      if (exists) throw conflict('User email already exists');

      const roles: RoleName[] = req.body.roles;
      const permissions = Array.from(new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? [])));
      const now = new Date().toISOString();
      const user = {
        id: uuidv4(),
        organizationId: req.user!.organizationId,
        email: req.body.email.toLowerCase(),
        passwordHash,
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        supplierId: req.body.supplierId ?? null,
        approvalLimit: req.body.approvalLimit,
        isActive: true,
        tokenVersion: 1,
        roles,
        permissions,
        plantIds: req.body.plantIds,
        warehouseIds: req.body.warehouseIds,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);
      recordAudit(db, {
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        requestId: req.requestId,
        afterData: { email: user.email, roles: user.roles },
      });
      const { passwordHash: _ph, ...safe } = user;
      void _ph;
      return safe;
    });
    sendSuccess(req, res, created, 'User created', 201);
  } catch (err) {
    next(err);
  }
});

usersRouter.patch(
  '/:id/permissions',
  requireRoles('ADMINISTRATOR'),
  validateRequest({ body: updatePermissionsSchema }),
  async (req, res, next) => {
    try {
      const targetUserId = param(req, 'id');
      const updated = await dbStore.withTransaction([`user:${targetUserId}`], (db) => {
        const user = db.users.find((u) => u.id === targetUserId && u.organizationId === req.user!.organizationId);
        if (!user) throw notFound('User');

        const before = { roles: user.roles, plantIds: user.plantIds, warehouseIds: user.warehouseIds, approvalLimit: user.approvalLimit };
        if (req.body.roles) {
          user.roles = req.body.roles;
          user.permissions = Array.from(new Set(user.roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? [])));
        }
        if (req.body.plantIds) user.plantIds = req.body.plantIds;
        if (req.body.warehouseIds) user.warehouseIds = req.body.warehouseIds;
        if (req.body.approvalLimit !== undefined) user.approvalLimit = req.body.approvalLimit;
        if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
        user.tokenVersion += 1;
        user.updatedAt = new Date().toISOString();

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'USER_PERMISSIONS_UPDATED',
          entityType: 'User',
          entityId: user.id,
          requestId: req.requestId,
          beforeData: before,
          afterData: { roles: user.roles, plantIds: user.plantIds, warehouseIds: user.warehouseIds, approvalLimit: user.approvalLimit },
        });
        const { passwordHash: _ph2, ...safe } = user;
        void _ph2;
        return safe;
      });
      sendSuccess(req, res, updated, 'User permissions updated');
    } catch (err) {
      next(err);
    }
  },
);
