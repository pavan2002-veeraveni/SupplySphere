import crypto from 'node:crypto';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { badRequest, notFound, unauthorized } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const integrationsRouter = Router();

const barcodeScanSchema = z.object({
  code: z.string().min(2),
  format: z.enum(['BARCODE', 'QR']).default('QR'),
});

const csvImportSchema = z.object({
  jobType: z.enum(['MATERIALS_CSV', 'EDI_850_PO']).default('MATERIALS_CSV'),
  fileName: z.string().min(1),
  content: z.string().min(5),
});

const shippingQuoteSchema = z.object({
  carrier: z.string().default('FedEx Freight Sandbox'),
  weightKg: z.number().positive(),
  destinationZip: z.string().min(3),
});

/**
 * Public inbound webhook endpoint secured by HMAC-SHA256 signature verification
 * and idempotent externalEventId deduplication.
 */
integrationsRouter.post('/webhooks/:source', async (req, res, next) => {
  try {
    const signature = req.header('x-webhook-signature');
    const rawBody = JSON.stringify(req.body ?? {});
    const expectedSig = crypto
      .createHmac('sha256', env.WEBHOOK_SIGNING_SECRET)
      .update(rawBody)
      .digest('hex');

    if (!signature || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
      throw unauthorized('Invalid webhook HMAC signature');
    }

    const externalEventId = String(req.body?.eventId ?? req.header('x-event-id') ?? uuidv4());
    const eventType = String(req.body?.eventType ?? 'GENERIC_EVENT');

    const result = await dbStore.withTransaction([`webhook:${externalEventId}`], (db) => {
      const duplicate = db.webhookEvents.find((w) => w.externalEventId === externalEventId);
      if (duplicate) {
        return { duplicate: true, event: duplicate };
      }

      const shouldFail = req.body?.simulateTransientFailure === true;
      const now = new Date().toISOString();
      const evt = {
        id: uuidv4(),
        organizationId: db.organization.id,
        source: param(req, 'source'),
        eventType,
        externalEventId,
        signatureValid: true,
        payload: req.body,
        status: shouldFail ? ('FAILED' as const) : ('PROCESSED' as const),
        retryCount: 0,
        lastError: shouldFail ? 'Simulated downstream timeout during webhook processing' : null,
        processedAt: shouldFail ? null : now,
        createdAt: now,
      };
      db.webhookEvents.unshift(evt);

      // Idempotent payment & refund webhook side-effects on SupplierInvoice
      if (!shouldFail && typeof req.body?.invoiceId === 'string') {
        const invoice = db.supplierInvoices.find((i) => i.id === req.body.invoiceId);
        if (invoice) {
          if (eventType === 'PAYMENT_SETTLED' && invoice.status !== 'PAID') {
            invoice.status = 'PAID';
            invoice.paidAt = now;
          } else if (eventType === 'PAYMENT_REFUNDED' && invoice.status === 'PAID') {
            invoice.status = 'DISPUTED';
            invoice.paidAt = null;
          }
        }
      }
      return { duplicate: false, event: evt };
    });

    sendSuccess(req, res, result.event, result.duplicate ? 'Duplicate webhook ignored idempotently' : 'Webhook accepted', 202);
  } catch (err) {
    next(err);
  }
});

// Authenticated endpoints below
integrationsRouter.use(authenticationMiddleware);

integrationsRouter.get('/configs', requirePermissions('integrations:read', 'warehouses:read'), (req, res) => {
  sendSuccess(
    req,
    res,
    {
      configs: dbStore.data.integrationConfigs.filter((c) => c.organizationId === req.user!.organizationId),
      recentLogs: dbStore.data.integrationLogs.slice(0, 50),
      webhookEvents: dbStore.data.webhookEvents.slice(0, 50),
    },
    'Integration configurations and logs retrieved (Sandbox/Mock providers labelled)',
  );
});

integrationsRouter.post(
  '/webhooks/:id/retry',
  requirePermissions('integrations:write', 'warehouses:write'),
  async (req, res, next) => {
    try {
      const evtId = param(req, 'id');
      const recovered = await dbStore.withTransaction([`webhook:retry:${evtId}`], (db) => {
        const evt = db.webhookEvents.find(
          (w) => w.id === evtId && w.organizationId === req.user!.organizationId,
        );
        if (!evt) throw notFound('Webhook Event');

        evt.retryCount += 1;
        evt.status = 'PROCESSED';
        evt.lastError = null;
        evt.processedAt = new Date().toISOString();

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'WEBHOOK_EVENT_RECOVERED',
          entityType: 'WebhookEvent',
          entityId: evt.id,
          requestId: req.requestId,
          afterData: { retryCount: evt.retryCount, status: evt.status },
        });
        return evt;
      });
      sendSuccess(req, res, recovered, 'Failed webhook event recovered safely');
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.post(
  '/barcode/scan',
  requirePermissions('inventory:read', 'warehouses:read', 'integrations:read'),
  validateRequest({ body: barcodeScanSchema }),
  (req, res, next) => {
    const code = req.body.code.trim().toUpperCase();
    const material = dbStore.data.materials.find((m) => m.sku.toUpperCase() === code);
    const lot = dbStore.data.lots.find((l) => l.lotNumber.toUpperCase() === code);
    const batch = dbStore.data.batches.find((b) => b.batchNumber.toUpperCase() === code);

    if (!material && !lot && !batch) {
      next(notFound(`Barcode/QR target ${code}`));
      return;
    }

    sendSuccess(
      req,
      res,
      {
        format: req.body.format,
        scannedCode: code,
        matchedType: material ? 'MATERIAL' : lot ? 'INVENTORY_LOT' : 'PRODUCTION_BATCH',
        material: material ?? null,
        lot: lot ?? null,
        batch: batch ?? null,
      },
      'Scan resolved',
    );
  },
);

integrationsRouter.post(
  '/mock/supplier-ack/:poId',
  requirePermissions('purchase_orders:write', 'integrations:write'),
  async (req, res, next) => {
    try {
      const poId = param(req, 'poId');
      const log = await dbStore.withTransaction([`int:sup:${poId}`], (db) => {
        const po = db.purchaseOrders.find(
          (p) => p.id === poId && p.organizationId === req.user!.organizationId,
        );
        if (!po) throw notFound('Purchase Order');

        const entry = {
          id: uuidv4(),
          integrationConfigId: 'int-supplier-mock',
          direction: 'OUTBOUND',
          status: 'SUCCESS_MOCK',
          requestPayload: { poNumber: po.poNumber, supplierId: po.supplierId, mode: 'MOCK_PROVIDER' },
          responsePayload: {
            acknowledged: true,
            mockReference: `MOCK-ACK-${po.poNumber}`,
            estimatedDispatchDate: po.expectedDate,
            disclaimer: 'SANDBOX_MOCK_INTEGRATION_NOT_LIVE',
          },
          errorMessage: null,
          durationMs: 42,
          createdAt: new Date().toISOString(),
        };
        db.integrationLogs.unshift(entry);
        return entry;
      });
      sendSuccess(req, res, log, 'Mock supplier API acknowledgment recorded');
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.post(
  '/mock/shipping-quote',
  requirePermissions('dispatch:read', 'integrations:read'),
  validateRequest({ body: shippingQuoteSchema }),
  async (req, res, next) => {
    try {
      const rate = Number((18.5 + req.body.weightKg * 1.45).toFixed(2));
      const entry = await dbStore.withTransaction(['int:shipping-quote'], (db) => {
        const log = {
          id: uuidv4(),
          integrationConfigId: 'int-shipping-sandbox',
          direction: 'OUTBOUND',
          status: 'SUCCESS_MOCK',
          requestPayload: req.body,
          responsePayload: {
            provider: req.body.carrier,
            isMock: true,
            quotedUsd: rate,
            estimatedDays: 3,
          },
          errorMessage: null,
          durationMs: 28,
          createdAt: new Date().toISOString(),
        };
        db.integrationLogs.unshift(log);
        return log;
      });
      sendSuccess(req, res, entry.responsePayload, 'Sandbox shipping rate quote generated (Mock)');
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.post(
  '/import',
  requirePermissions('integrations:write', 'inventory:write'),
  validateRequest({ body: csvImportSchema }),
  async (req, res, next) => {
    try {
      const rawContent = req.body.content.trim();
      const isX12Edi = rawContent.startsWith('ISA*') || rawContent.includes('PO1*');
      const lines = isX12Edi
        ? rawContent
            .split(/~|\r?\n/)
            .map((s: string) => s.trim())
            .filter((s: string) => s.length > 0)
        : rawContent
            .split(/\r?\n/)
            .map((l: string) => l.trim())
            .filter((l: string) => l.length > 0);

      if (lines.length < 2) {
        throw badRequest('Import file must include valid header/control and at least one data record');
      }

      const result = await dbStore.withTransaction([`import:${req.user!.organizationId}`], (db) => {
        const errors: Array<{ row: number; message: string }> = [];
        let successRows = 0;

        if (isX12Edi) {
          const po1Segments = lines.filter((s: string) => s.startsWith('PO1*'));
          if (po1Segments.length === 0) {
            errors.push({ row: 1, message: 'X12 EDI 850 payload missing PO1 line item segments' });
          } else {
            po1Segments.forEach((seg: string, idx: number) => {
              // Format: PO1*<line>*<qty>*<uom>*<price>**VP*<sku>
              const parts = seg.split('*');
              const qty = Number(parts[2]);
              const price = Number(parts[4] ?? 0);
              const sku = parts[7] ?? parts[6];
              if (!sku || Number.isNaN(qty) || qty <= 0 || Number.isNaN(price) || price < 0) {
                errors.push({ row: idx + 1, message: `Malformed X12 PO1 segment: ${seg}` });
              } else {
                successRows += 1;
              }
            });
          }
        } else {
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c: string) => c.trim());
            if (req.body.jobType === 'MATERIALS_CSV') {
              const [sku, name, type = 'RAW', costStr = '0'] = cols;
              const cost = Number(costStr);
              if (!sku || !name || Number.isNaN(cost) || cost < 0) {
                errors.push({ row: i + 1, message: 'Malformed CSV row: expected sku,name,type,standardCost' });
                continue;
              }
              if (!db.materials.some((m) => m.sku.toUpperCase() === sku.toUpperCase())) {
                const now = new Date().toISOString();
                db.materials.push({
                  id: uuidv4(),
                  organizationId: req.user!.organizationId,
                  categoryId: 'cat-raw',
                  uomId: 'uom-ea',
                  sku: sku.toUpperCase(),
                  name,
                  type: ['RAW', 'SEMI_FINISHED', 'FINISHED', 'PACKAGING'].includes(type)
                    ? (type as 'RAW' | 'SEMI_FINISHED' | 'FINISHED' | 'PACKAGING')
                    : 'RAW',
                  standardCost: cost,
                  reorderPoint: 10,
                  safetyStock: 5,
                  leadTimeDays: 7,
                  isActive: true,
                  createdAt: now,
                  updatedAt: now,
                });
              }
              successRows += 1;
            } else {
              const [poRef, sku, qtyStr] = cols;
              const qty = Number(qtyStr);
              if (!poRef || !sku || Number.isNaN(qty) || qty <= 0) {
                errors.push({ row: i + 1, message: 'Malformed EDI 850 row: expected poRef,sku,qty' });
                continue;
              }
              successRows += 1;
            }
          }
        }

        const totalRows = isX12Edi ? Math.max(1, lines.filter((s: string) => s.startsWith('PO1*')).length) : lines.length - 1;
        const now = new Date().toISOString();
        const importJobId = uuidv4();
        db.importJobs.unshift({
          id: importJobId,
          organizationId: req.user!.organizationId,
          jobType: isX12Edi ? 'X12_EDI_850' : req.body.jobType,
          fileName: req.body.fileName,
          status: errors.length > 0 && successRows === 0 ? 'FAILED' : 'COMPLETED',
          totalRows,
          successRows,
          failedRows: errors.length,
          errorReport: errors,
          createdById: req.user!.userId,
          createdAt: now,
          updatedAt: now,
        });
        db.backgroundJobLogs.unshift({
          id: uuidv4(),
          queueName: 'supplysphere-import-export',
          jobId: importJobId,
          jobName: isX12Edi ? 'parse-x12-edi-850' : 'parse-csv-import',
          status: errors.length > 0 && successRows === 0 ? 'FAILED' : 'COMPLETED',
          attempts: 1,
          payload: { fileName: req.body.fileName, totalRows },
          errorMessage: errors.length > 0 ? `${errors.length} validation errors` : null,
          createdAt: now,
          completedAt: now,
        });

        const log = {
          id: uuidv4(),
          integrationConfigId: 'int-supplier-mock',
          direction: 'INBOUND',
          status: errors.length > 0 ? 'PARTIAL_VALIDATION_ERROR' : 'SUCCESS',
          requestPayload: { fileName: req.body.fileName, jobType: req.body.jobType, totalRows },
          responsePayload: { successRows, failedRows: errors.length, errors },
          errorMessage: errors.length > 0 ? `${errors.length} malformed rows rejected` : null,
          durationMs: 15,
          createdAt: now,
        };
        db.integrationLogs.unshift(log);
        return {
          importJobId,
          format: isX12Edi ? 'X12_EDI_850' : req.body.jobType,
          totalRows,
          successRows,
          failedRows: errors.length,
          errors,
        };
      });

      sendSuccess(req, res, result, 'Import validation processed', 200);
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.get('/export/inventory.csv', requirePermissions('inventory:read'), (_req, res) => {
  const header = 'SKU,Name,Warehouse,OnHand,Reserved,Available,UnitCost';
  const rows = dbStore.data.balances.map((b) => {
    const mat = dbStore.data.materials.find((m) => m.id === b.materialId);
    const wh = dbStore.data.warehouses.find((w) => w.id === b.warehouseId);
    const avail = Number((b.quantityOnHand - b.quantityReserved).toFixed(4));
    return `${mat?.sku ?? b.materialId},"${mat?.name ?? ''}",${wh?.code ?? b.warehouseId},${b.quantityOnHand},${b.quantityReserved},${avail},${b.unitCost}`;
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="supplysphere-inventory.csv"');
  res.send([header, ...rows].join('\n'));
});
