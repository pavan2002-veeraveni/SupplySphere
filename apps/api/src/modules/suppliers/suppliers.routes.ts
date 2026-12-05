import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertSupplierScope, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { createSupplierSchema, updateSupplierSchema } from './suppliers.schema.js';
import { suppliersService } from './suppliers.service.js';

export const suppliersRouter = Router();
suppliersRouter.use(authenticationMiddleware);

suppliersRouter.get(
  '/',
  requirePermissions('suppliers:read', 'supplier_portal:read'),
  (req, res) => {
    const isSupplier = req.user!.roles.includes('SUPPLIER');
    const items = suppliersService.list(req.user!.organizationId, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      supplierIdScope: isSupplier ? (req.user!.supplierId ?? '__NONE__') : null,
    });
    sendSuccess(req, res, items, 'Suppliers retrieved');
  },
);

suppliersRouter.get(
  '/:id',
  requirePermissions('suppliers:read', 'supplier_portal:read'),
  (req, res, next) => {
    try {
      assertSupplierScope(req, param(req, 'id'));
      const supplier = suppliersService.getById(req.user!.organizationId, param(req, 'id'));
      sendSuccess(req, res, supplier, 'Supplier retrieved');
    } catch (err) {
      next(err);
    }
  },
);

suppliersRouter.post(
  '/',
  requirePermissions('suppliers:write'),
  validateRequest({ body: createSupplierSchema }),
  async (req, res, next) => {
    try {
      const created = await suppliersService.create(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, created, 'Supplier registered', 201);
    } catch (err) {
      next(err);
    }
  },
);

suppliersRouter.patch(
  '/:id',
  requirePermissions('suppliers:write', 'supplier_portal:write'),
  validateRequest({ body: updateSupplierSchema }),
  async (req, res, next) => {
    try {
      assertSupplierScope(req, param(req, 'id'));
      // Suppliers cannot self-approve their status
      const patch = req.user!.roles.includes('SUPPLIER')
        ? { paymentTerms: req.body.paymentTerms }
        : req.body;
      const updated = await suppliersService.update(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        patch,
        req.requestId,
      );
      sendSuccess(req, res, updated, 'Supplier updated');
    } catch (err) {
      next(err);
    }
  },
);

suppliersRouter.post(
  '/:id/approve',
  requirePermissions('suppliers:write'),
  async (req, res, next) => {
    try {
      const approved = await suppliersService.approve(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.requestId,
      );
      sendSuccess(req, res, approved, 'Supplier approved');
    } catch (err) {
      next(err);
    }
  },
);
