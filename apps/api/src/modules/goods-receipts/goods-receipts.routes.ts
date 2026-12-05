import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertWarehouseAccess, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { createGoodsReceiptSchema } from './goods-receipts.schema.js';
import { goodsReceiptsService } from './goods-receipts.service.js';

export const goodsReceiptsRouter = Router();
goodsReceiptsRouter.use(authenticationMiddleware);

goodsReceiptsRouter.get('/', requirePermissions('goods_receipts:read'), (req, res) => {
  const list = goodsReceiptsService.list(req.user!.organizationId);
  sendSuccess(req, res, list, 'Goods receipts retrieved');
});

goodsReceiptsRouter.post(
  '/',
  requirePermissions('goods_receipts:write'),
  validateRequest({ body: createGoodsReceiptSchema }),
  async (req, res, next) => {
    try {
      assertWarehouseAccess(req, req.body.warehouseId);
      const created = await goodsReceiptsService.create(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, created, 'Goods receipt created', 201);
    } catch (err) {
      next(err);
    }
  },
);

goodsReceiptsRouter.post(
  '/:id/post',
  requirePermissions('goods_receipts:write'),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.header('idempotency-key') ?? req.body?.idempotencyKey;
      const posted = await goodsReceiptsService.post(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        idempotencyKey,
        req.requestId,
      );
      sendSuccess(req, res, posted, 'Goods receipt posted to inventory ledger');
    } catch (err) {
      next(err);
    }
  },
);
