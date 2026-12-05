import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import {
  assertPlantAccess,
  assertSupplierScope,
  requirePermissions,
} from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import {
  approvePurchaseOrderSchema,
  createPurchaseOrderSchema,
  createRequisitionSchema,
  updatePurchaseOrderSchema,
} from './purchase-orders.schema.js';
import { purchaseOrdersService } from './purchase-orders.service.js';

export const purchaseOrdersRouter = Router();
purchaseOrdersRouter.use(authenticationMiddleware);

purchaseOrdersRouter.get(
  '/',
  requirePermissions('purchase_orders:read', 'purchase_orders:read_own'),
  (req, res) => {
    const isSupplier = req.user!.roles.includes('SUPPLIER');
    const list = purchaseOrdersService.list(req.user!.organizationId, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      supplierIdScope: isSupplier ? (req.user!.supplierId ?? '__NONE__') : null,
    });
    sendSuccess(req, res, list, 'Purchase orders retrieved');
  },
);

purchaseOrdersRouter.get(
  '/requisitions',
  requirePermissions('procurement:read', 'purchase_orders:read'),
  (req, res) => {
    const list = purchaseOrdersService.listRequisitions(req.user!.organizationId);
    sendSuccess(req, res, list, 'Purchase requisitions retrieved');
  },
);

purchaseOrdersRouter.post(
  '/requisitions',
  requirePermissions('procurement:write', 'planning:write'),
  validateRequest({ body: createRequisitionSchema }),
  async (req, res, next) => {
    try {
      assertPlantAccess(req, req.body.plantId);
      const created = await purchaseOrdersService.createRequisition(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, created, 'Purchase requisition created', 201);
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.get(
  '/:id',
  requirePermissions('purchase_orders:read', 'purchase_orders:read_own'),
  (req, res, next) => {
    try {
      const po = purchaseOrdersService.getById(req.user!.organizationId, param(req, 'id'));
      assertSupplierScope(req, po.supplierId);
      sendSuccess(req, res, po, 'Purchase order retrieved');
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.post(
  '/',
  requirePermissions('purchase_orders:write'),
  validateRequest({ body: createPurchaseOrderSchema }),
  async (req, res, next) => {
    try {
      assertPlantAccess(req, req.body.plantId);
      const po = await purchaseOrdersService.create(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, po, 'Purchase order created', 201);
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.patch(
  '/:id',
  requirePermissions('purchase_orders:write'),
  validateRequest({ body: updatePurchaseOrderSchema }),
  async (req, res, next) => {
    try {
      const po = await purchaseOrdersService.update(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, po, 'Purchase order updated');
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.post(
  '/:id/submit',
  requirePermissions('purchase_orders:write'),
  async (req, res, next) => {
    try {
      const po = await purchaseOrdersService.submit(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.requestId,
      );
      sendSuccess(req, res, po, 'Purchase order submitted for approval');
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.post(
  '/:id/approve',
  requirePermissions('purchase_orders:approve'),
  validateRequest({ body: approvePurchaseOrderSchema }),
  async (req, res, next) => {
    try {
      const po = await purchaseOrdersService.approve(
        req.user!.organizationId,
        req.user!.userId,
        req.user!.approvalLimit,
        req.user!.roles.includes('ADMINISTRATOR'),
        param(req, 'id'),
        req.body.decision,
        req.body.comments,
        req.requestId,
      );
      sendSuccess(req, res, po, `Purchase order ${req.body.decision.toLowerCase()}`);
    } catch (err) {
      next(err);
    }
  },
);

purchaseOrdersRouter.post(
  '/:id/send',
  requirePermissions('purchase_orders:write'),
  async (req, res, next) => {
    try {
      const po = await purchaseOrdersService.sendToSupplier(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.requestId,
      );
      sendSuccess(req, res, po, 'Purchase order sent to supplier');
    } catch (err) {
      next(err);
    }
  },
);
