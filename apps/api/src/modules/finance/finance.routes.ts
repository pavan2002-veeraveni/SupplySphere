import { Router } from 'express';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import type { SupplierInvoiceRecord } from '../../database/types.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertSupplierScope, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { conflict, notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const financeRouter: Router = Router();
financeRouter.use(authenticationMiddleware);

const refundSchema = z.object({
  reason: z.string().min(3).default('Supplier credit / refund issued'),
  idempotencyKey: z.string().optional(),
});

financeRouter.get(
  '/invoices',
  requirePermissions('finance:read', 'purchase_orders:read', 'supplier_portal:read'),
  (req, res) => {
    const isSupplier = req.user!.roles.includes('SUPPLIER');
    let invoices = dbStore.data.supplierInvoices.filter(
      (inv) => inv.organizationId === req.user!.organizationId,
    );
    if (isSupplier) {
      const supId = req.user!.supplierId ?? '__NONE__';
      invoices = invoices.filter((inv) => inv.supplierId === supId);
    }
    sendSuccess(req, res, invoices, 'Supplier invoices retrieved');
  },
);

financeRouter.get(
  '/invoices/:id',
  requirePermissions('finance:read', 'purchase_orders:read', 'supplier_portal:read'),
  (req, res, next) => {
    try {
      const invId = param(req, 'id');
      const inv = dbStore.data.supplierInvoices.find(
        (i) => i.id === invId && i.organizationId === req.user!.organizationId,
      );
      if (!inv) throw notFound('Supplier Invoice');
      assertSupplierScope(req, inv.supplierId);
      sendSuccess(req, res, inv, 'Supplier invoice retrieved');
    } catch (err) {
      next(err);
    }
  },
);

financeRouter.post('/invoices/:id/pay', requirePermissions('finance:write'), async (req, res, next) => {
  try {
    const invId = param(req, 'id');
    const idempotencyKey = req.header('idempotency-key') ?? req.body?.idempotencyKey;
    const endpoint = `/api/v1/finance/invoices/${invId}/pay`;

    const paid = await dbStore.withTransaction([`inv:${invId}`], (db) => {
      if (idempotencyKey) {
        const prev = db.idempotencyRecords.find((r) => r.key === idempotencyKey && r.endpoint === endpoint);
        if (prev) return prev.responseBody as SupplierInvoiceRecord;
      }

      const inv = db.supplierInvoices.find(
        (i) => i.id === invId && i.organizationId === req.user!.organizationId,
      );
      if (!inv) throw notFound('Supplier Invoice');
      if (inv.status === 'PAID') {
        throw conflict('Supplier invoice is already PAID', 'IDEMPOTENCY_CONFLICT');
      }

      const now = new Date().toISOString();
      inv.status = 'PAID';
      inv.paidAt = now;

      if (idempotencyKey) {
        db.idempotencyRecords.push({
          key: idempotencyKey,
          endpoint,
          actorId: req.user!.userId,
          statusCode: 200,
          responseBody: structuredClone(inv),
          createdAt: now,
        });
      }

      recordAudit(db, {
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        action: 'SUPPLIER_INVOICE_PAID',
        entityType: 'SupplierInvoice',
        entityId: inv.id,
        requestId: req.requestId,
        afterData: { amount: inv.amount, status: inv.status },
      });
      return inv;
    });
    sendSuccess(req, res, paid, 'Supplier invoice marked paid');
  } catch (err) {
    next(err);
  }
});

financeRouter.post(
  '/invoices/:id/refund',
  requirePermissions('finance:write'),
  validateRequest({ body: refundSchema }),
  async (req, res, next) => {
    try {
      const invId = param(req, 'id');
      const idempotencyKey = req.header('idempotency-key') ?? req.body.idempotencyKey;
      const endpoint = `/api/v1/finance/invoices/${invId}/refund`;

      const refunded = await dbStore.withTransaction([`inv:${invId}`], (db) => {
        if (idempotencyKey) {
          const prev = db.idempotencyRecords.find((r) => r.key === idempotencyKey && r.endpoint === endpoint);
          if (prev) return prev.responseBody as SupplierInvoiceRecord;
        }

        const inv = db.supplierInvoices.find(
          (i) => i.id === invId && i.organizationId === req.user!.organizationId,
        );
        if (!inv) throw notFound('Supplier Invoice');
        if (inv.status !== 'PAID') {
          throw conflict(
            `Only PAID invoices can be refunded (current status: ${inv.status})`,
            'INVALID_STATE_TRANSITION',
          );
        }

        const now = new Date().toISOString();
        inv.status = 'DISPUTED';
        inv.paidAt = null;

        if (idempotencyKey) {
          db.idempotencyRecords.push({
            key: idempotencyKey,
            endpoint,
            actorId: req.user!.userId,
            statusCode: 200,
            responseBody: structuredClone(inv),
            createdAt: now,
          });
        }

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'SUPPLIER_INVOICE_REFUNDED',
          entityType: 'SupplierInvoice',
          entityId: inv.id,
          requestId: req.requestId,
          afterData: { status: inv.status, reason: req.body.reason },
        });
        return inv;
      });
      sendSuccess(req, res, refunded, 'Supplier invoice refund processed idempotently');
    } catch (err) {
      next(err);
    }
  },
);
