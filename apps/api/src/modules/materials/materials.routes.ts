import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { conflict } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const materialsRouter = Router();
materialsRouter.use(authenticationMiddleware);

const createMaterialSchema = z.object({
  categoryId: z.string().default('cat-raw'),
  uomId: z.string().default('uom-ea'),
  sku: z.string().min(2),
  name: z.string().min(2),
  description: z.string().optional(),
  type: z.enum(['RAW', 'SEMI_FINISHED', 'FINISHED', 'PACKAGING']).default('RAW'),
  standardCost: z.number().nonnegative().default(0),
  reorderPoint: z.number().nonnegative().default(0),
  safetyStock: z.number().nonnegative().default(0),
  leadTimeDays: z.number().int().nonnegative().default(7),
});

materialsRouter.get('/', requirePermissions('materials:read', 'inventory:read', 'bom:read'), (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase() : '';
  const type = typeof req.query.type === 'string' ? req.query.type : '';
  let items = dbStore.data.materials.filter((m) => m.organizationId === req.user!.organizationId);
  if (type) items = items.filter((m) => m.type === type);
  if (search) items = items.filter((m) => m.sku.toLowerCase().includes(search) || m.name.toLowerCase().includes(search));
  sendSuccess(req, res, items, 'Materials retrieved');
});

materialsRouter.get('/units', (_req, res) => {
  sendSuccess(_req, res, { uoms: dbStore.data.uoms, conversions: dbStore.data.unitConversions }, 'Units of measure retrieved');
});

materialsRouter.post(
  '/',
  requirePermissions('inventory:write', 'bom:write'),
  validateRequest({ body: createMaterialSchema }),
  async (req, res, next) => {
    try {
      const created = await dbStore.withTransaction([`materials:${req.user!.organizationId}`], (db) => {
        if (db.materials.some((m) => m.organizationId === req.user!.organizationId && m.sku.toLowerCase() === req.body.sku.toLowerCase())) {
          throw conflict(`Material SKU ${req.body.sku} already exists`);
        }
        const now = new Date().toISOString();
        const mat = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          ...req.body,
          sku: req.body.sku.toUpperCase(),
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        db.materials.push(mat);
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'MATERIAL_CREATED',
          entityType: 'Material',
          entityId: mat.id,
          requestId: req.requestId,
          afterData: { sku: mat.sku, name: mat.name },
        });
        return mat;
      });
      sendSuccess(req, res, created, 'Material created', 201);
    } catch (err) {
      next(err);
    }
  },
);
