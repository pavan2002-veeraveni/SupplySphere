import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertWarehouseAccess, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { sendSuccess } from '../../utils/response.js';
import { stockAdjustmentSchema, stockTransferSchema } from './inventory.schema.js';
import { inventoryService } from './inventory.service.js';

export const inventoryRouter = Router();
inventoryRouter.use(authenticationMiddleware);

inventoryRouter.get('/balances', requirePermissions('inventory:read'), (req, res) => {
  const balances = inventoryService.getBalances(req.user!.organizationId, {
    materialId: typeof req.query.materialId === 'string' ? req.query.materialId : undefined,
    warehouseId: typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
    lowStockOnly: req.query.lowStockOnly === 'true',
  });
  sendSuccess(req, res, balances, 'Inventory balances retrieved');
});

inventoryRouter.get('/ledger', requirePermissions('inventory:read'), (req, res) => {
  const entries = inventoryService.getLedger(req.user!.organizationId, {
    materialId: typeof req.query.materialId === 'string' ? req.query.materialId : undefined,
    warehouseId: typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
    movementType: typeof req.query.movementType === 'string' ? req.query.movementType : undefined,
  });
  sendSuccess(req, res, entries, 'Inventory ledger retrieved');
});

inventoryRouter.post(
  '/adjustments',
  requirePermissions('inventory:adjust'),
  validateRequest({ body: stockAdjustmentSchema }),
  async (req, res, next) => {
    try {
      assertWarehouseAccess(req, req.body.warehouseId);
      const result = await inventoryService.adjustStock(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, result, 'Stock adjustment recorded in inventory ledger', 201);
    } catch (err) {
      next(err);
    }
  },
);

inventoryRouter.post(
  '/transfers',
  requirePermissions('inventory:transfer'),
  validateRequest({ body: stockTransferSchema }),
  async (req, res, next) => {
    try {
      assertWarehouseAccess(req, req.body.fromWarehouseId);
      assertWarehouseAccess(req, req.body.toWarehouseId);
      const transfer = await inventoryService.transferStock(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, transfer, 'Stock transfer completed', 201);
    } catch (err) {
      next(err);
    }
  },
);
