import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const productionRouter = Router();
productionRouter.use(authenticationMiddleware);

const createDowntimeSchema = z.object({
  plantId: z.string().min(1),
  workOrderId: z.string().optional(),
  workCenter: z.string().min(2),
  reasonCode: z.string().min(2),
  description: z.string().optional(),
  durationMinutes: z.number().int().positive(),
});

productionRouter.get('/batches', requirePermissions('production:read', 'quality:read', 'dispatch:read'), (req, res) => {
  const batches = dbStore.data.batches.filter((b) => b.organizationId === req.user!.organizationId);
  sendSuccess(req, res, batches, 'Production batches retrieved');
});

/**
 * End-to-End Batch Genealogy Trace:
 * Supplier -> Purchase Order -> Goods Receipt -> Raw Material Lot -> Material Issue -> Production Batch -> Quality Inspection -> Dispatch
 */
productionRouter.get(
  '/batches/:id/genealogy',
  requirePermissions('production:read', 'quality:read', 'audit:read'),
  (req, res, next) => {
    try {
      const batch = dbStore.data.batches.find(
        (b) => b.id === param(req, 'id') && b.organizationId === req.user!.organizationId,
      );
      if (!batch) throw notFound('Production Batch');

      const workOrder = dbStore.data.workOrders.find((w) => w.id === batch.workOrderId);
      const product = workOrder ? dbStore.data.products.find((p) => p.id === workOrder.productId) : null;
      const consumptions = dbStore.data.consumptions.filter(
        (c) => c.productionBatchId === batch.id || c.workOrderId === batch.workOrderId,
      );

      const rawMaterialTrace = consumptions.map((cons) => {
        const material = dbStore.data.materials.find((m) => m.id === cons.materialId);
        const lot = cons.lotId ? dbStore.data.lots.find((l) => l.id === cons.lotId) : null;
        const supplier = lot?.supplierId ? dbStore.data.suppliers.find((s) => s.id === lot.supplierId) : null;
        const grn = lot?.goodsReceiptItemId
          ? dbStore.data.goodsReceipts.find((g) => g.items.some((i) => i.id === lot.goodsReceiptItemId))
          : null;
        const po = grn ? dbStore.data.purchaseOrders.find((p) => p.id === grn.purchaseOrderId) : null;

        return {
          materialSku: material?.sku ?? cons.materialId,
          materialName: material?.name ?? 'Unknown',
          issuedQty: cons.issuedQty,
          consumedQty: cons.consumedQty,
          lotNumber: lot?.lotNumber ?? null,
          supplier: supplier ? { id: supplier.id, code: supplier.code, name: supplier.name } : null,
          purchaseOrder: po ? { id: po.id, poNumber: po.poNumber } : null,
          goodsReceipt: grn ? { id: grn.id, receiptNumber: grn.receiptNumber } : null,
        };
      });

      const inspections = dbStore.data.inspections.filter((i) => i.productionBatchId === batch.id);
      const qualityHolds = dbStore.data.qualityHolds.filter((h) => h.productionBatchId === batch.id);
      const dispatches = dbStore.data.dispatchOrders
        .filter((d) => d.items.some((i) => i.productionBatchId === batch.id))
        .map((d) => ({
          id: d.id,
          dispatchNumber: d.dispatchNumber,
          customerName: d.customerName,
          status: d.status,
          trackingNumber: d.shipment?.trackingNumber ?? null,
        }));

      sendSuccess(
        req,
        res,
        {
          batch,
          workOrder: workOrder ? { id: workOrder.id, workOrderNumber: workOrder.workOrderNumber } : null,
          product: product ? { id: product.id, sku: product.sku, name: product.name } : null,
          rawMaterialTrace,
          inspections,
          qualityHolds,
          dispatches,
        },
        'End-to-end batch genealogy retrieved',
      );
    } catch (err) {
      next(err);
    }
  },
);

productionRouter.get('/downtime', requirePermissions('production:read'), (req, res) => {
  sendSuccess(req, res, dbStore.data.downtimes, 'Production downtime events retrieved');
});

productionRouter.post(
  '/downtime',
  requirePermissions('production:write'),
  validateRequest({ body: createDowntimeSchema }),
  async (req, res, next) => {
    try {
      const created = await dbStore.withTransaction(['downtime:create'], (db) => {
        const now = new Date();
        const started = new Date(now.getTime() - req.body.durationMinutes * 60_000).toISOString();
        const rec = {
          id: uuidv4(),
          plantId: req.body.plantId,
          workOrderId: req.body.workOrderId,
          workCenter: req.body.workCenter,
          reasonCode: req.body.reasonCode,
          description: req.body.description ?? '',
          startedAt: started,
          endedAt: now.toISOString(),
          durationMinutes: req.body.durationMinutes,
        };
        db.downtimes.unshift(rec);
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'PRODUCTION_DOWNTIME_LOGGED',
          entityType: 'ProductionDowntime',
          entityId: rec.id,
          requestId: req.requestId,
        });
        return rec;
      });
      sendSuccess(req, res, created, 'Production downtime logged', 201);
    } catch (err) {
      next(err);
    }
  },
);
