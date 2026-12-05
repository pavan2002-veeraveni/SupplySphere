import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertPlantAccess, assertWarehouseAccess, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { conflict, notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const warehousesRouter = Router();
warehousesRouter.use(authenticationMiddleware);

const createWarehouseSchema = z.object({
  plantId: z.string().min(1),
  code: z.string().min(2),
  name: z.string().min(2),
});

const createBinSchema = z.object({
  code: z.string().min(2),
  zone: z.string().default('GENERAL'),
});

warehousesRouter.get('/', requirePermissions('warehouses:read', 'inventory:read'), (req, res) => {
  const list = dbStore.data.warehouses.filter((w) => w.organizationId === req.user!.organizationId);
  sendSuccess(req, res, list, 'Warehouses retrieved');
});

warehousesRouter.post(
  '/',
  requirePermissions('warehouses:write'),
  validateRequest({ body: createWarehouseSchema }),
  async (req, res, next) => {
    try {
      assertPlantAccess(req, req.body.plantId);
      const created = await dbStore.withTransaction([`wh:org:${req.user!.organizationId}`], (db) => {
        const dup = db.warehouses.some(
          (w) => w.organizationId === req.user!.organizationId && w.code.toLowerCase() === req.body.code.toLowerCase(),
        );
        if (dup) throw conflict(`Warehouse code ${req.body.code} already exists`);
        const now = new Date().toISOString();
        const wh = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          plantId: req.body.plantId,
          code: req.body.code.toUpperCase(),
          name: req.body.name,
          isActive: true,
          bins: [],
          createdAt: now,
          updatedAt: now,
        };
        db.warehouses.push(wh);
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'WAREHOUSE_CREATED',
          entityType: 'Warehouse',
          entityId: wh.id,
          requestId: req.requestId,
        });
        return wh;
      });
      sendSuccess(req, res, created, 'Warehouse created', 201);
    } catch (err) {
      next(err);
    }
  },
);

warehousesRouter.post(
  '/:id/bins',
  requirePermissions('warehouses:write'),
  validateRequest({ body: createBinSchema }),
  async (req, res, next) => {
    try {
      assertWarehouseAccess(req, param(req, 'id'));
      const bin = await dbStore.withTransaction([`wh:${param(req, 'id')}`], (db) => {
        const wh = db.warehouses.find((w) => w.id === param(req, 'id') && w.organizationId === req.user!.organizationId);
        if (!wh) throw notFound('Warehouse');
        if (wh.bins.some((b) => b.code.toLowerCase() === req.body.code.toLowerCase())) {
          throw conflict(`Bin ${req.body.code} already exists in warehouse ${wh.code}`);
        }
        const newBin = {
          id: uuidv4(),
          warehouseId: wh.id,
          code: req.body.code.toUpperCase(),
          zone: req.body.zone,
          isActive: true,
        };
        wh.bins.push(newBin);
        return newBin;
      });
      sendSuccess(req, res, bin, 'Warehouse bin created', 201);
    } catch (err) {
      next(err);
    }
  },
);
