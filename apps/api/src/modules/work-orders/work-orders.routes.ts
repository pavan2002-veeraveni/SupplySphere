import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertPlantAccess, assertWarehouseAccess, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import {
  completeWorkOrderSchema,
  createOperationSchema,
  createWorkOrderSchema,
  issueMaterialsSchema,
  reserveMaterialsSchema,
  returnMaterialsSchema,
} from './work-orders.schema.js';
import { workOrdersService } from './work-orders.service.js';

export const workOrdersRouter = Router();
workOrdersRouter.use(authenticationMiddleware);

workOrdersRouter.get('/', requirePermissions('work_orders:read'), (req, res) => {
  const list = workOrdersService.list(req.user!.organizationId);
  sendSuccess(req, res, list, 'Work orders retrieved');
});

workOrdersRouter.get('/:id', requirePermissions('work_orders:read'), (req, res, next) => {
  try {
    const detail = workOrdersService.getById(req.user!.organizationId, param(req, 'id'));
    sendSuccess(req, res, detail, 'Work order retrieved');
  } catch (err) {
    next(err);
  }
});

workOrdersRouter.post(
  '/',
  requirePermissions('work_orders:write'),
  validateRequest({ body: createWorkOrderSchema }),
  async (req, res, next) => {
    try {
      assertPlantAccess(req, req.body.plantId);
      assertWarehouseAccess(req, req.body.warehouseId);
      const wo = await workOrdersService.create(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, wo, 'Work order created', 201);
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post(
  '/:id/reservations',
  requirePermissions('reservations:write', 'work_orders:write'),
  validateRequest({ body: reserveMaterialsSchema }),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.header('idempotency-key') ?? req.body.idempotencyKey;
      const resv = await workOrdersService.reserveMaterials(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body.items,
        idempotencyKey,
        req.requestId,
      );
      sendSuccess(req, res, resv, 'Materials reserved atomically', 201);
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post(
  '/:id/release',
  requirePermissions('work_orders:release'),
  async (req, res, next) => {
    try {
      const wo = await workOrdersService.releaseWorkOrder(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.requestId,
      );
      sendSuccess(req, res, wo, 'Work order released');
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post(
  '/:id/start',
  requirePermissions('work_orders:write', 'production:write'),
  async (req, res, next) => {
    try {
      const result = await workOrdersService.startWorkOrder(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.requestId,
      );
      sendSuccess(req, res, result, 'Work order started');
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post(
  '/:id/material-issues',
  requirePermissions('production:write', 'inventory:write'),
  validateRequest({ body: issueMaterialsSchema }),
  async (req, res, next) => {
    try {
      const result = await workOrdersService.issueMaterials(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body.items,
        req.requestId,
      );
      sendSuccess(req, res, result, 'Materials issued to work order', 201);
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post(
  '/:id/complete',
  requirePermissions('production:write', 'work_orders:write'),
  validateRequest({ body: completeWorkOrderSchema }),
  async (req, res, next) => {
    try {
      const result = await workOrdersService.completeWorkOrder(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, result, 'Work order completed and finished goods posted');
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.post('/:id/cancel', requirePermissions('work_orders:write'), async (req, res, next) => {
  try {
    const wo = await workOrdersService.cancelWorkOrder(
      req.user!.organizationId,
      req.user!.userId,
      param(req, 'id'),
      req.requestId,
    );
    sendSuccess(req, res, wo, 'Work order cancelled and reservations released');
  } catch (err) {
    next(err);
  }
});

workOrdersRouter.post(
  '/:id/material-returns',
  requirePermissions('production:write', 'inventory:write'),
  validateRequest({ body: returnMaterialsSchema }),
  async (req, res, next) => {
    try {
      const result = await workOrdersService.returnMaterials(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, result, 'Unused materials returned to inventory ledger', 201);
    } catch (err) {
      next(err);
    }
  },
);

workOrdersRouter.get('/:id/operations', requirePermissions('work_orders:read'), (req, res) => {
  sendSuccess(req, res, workOrdersService.listOperations(param(req, 'id')), 'Work order operations retrieved');
});

workOrdersRouter.post(
  '/:id/operations',
  requirePermissions('work_orders:write'),
  validateRequest({ body: createOperationSchema }),
  async (req, res, next) => {
    try {
      const op = await workOrdersService.addOperation(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, op, 'Work order operation added', 201);
    } catch (err) {
      next(err);
    }
  },
);
