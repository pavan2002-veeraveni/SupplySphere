import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { assertWarehouseAccess, requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { addQty, subQty } from '../../utils/decimal.js';
import { conflict, notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

export const dispatchRouter = Router();
dispatchRouter.use(authenticationMiddleware);

const createDispatchSchema = z.object({
  warehouseId: z.string().min(1),
  customerName: z.string().min(2),
  destinationAddress: z.string().min(5),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        materialId: z.string().min(1),
        productionBatchId: z.string().optional(),
        lotId: z.string().optional(),
        quantity: z.number().positive(),
      }),
    )
    .min(1),
});

const shipDispatchSchema = z.object({
  carrierName: z.string().default('FedEx Freight Sandbox'),
  trackingNumber: z.string().optional(),
});

const deliverSchema = z.object({
  receivedBy: z.string().min(2),
  notes: z.string().optional(),
});

const trackingEventSchema = z.object({
  status: z.string().min(2),
  location: z.string().min(2),
  details: z.string().optional(),
});

dispatchRouter.get('/', requirePermissions('dispatch:read'), (req, res) => {
  const orders = dbStore.data.dispatchOrders.filter((d) => d.organizationId === req.user!.organizationId);
  sendSuccess(req, res, orders, 'Dispatch orders retrieved');
});

dispatchRouter.get('/tracking/:trackingNumber', requirePermissions('dispatch:read'), (req, res, next) => {
  const trk = param(req, 'trackingNumber').trim();
  const order = dbStore.data.dispatchOrders.find(
    (d) => d.organizationId === req.user!.organizationId && d.shipment?.trackingNumber === trk,
  );
  if (!order || !order.shipment) {
    next(notFound('Shipment Tracking'));
    return;
  }
  sendSuccess(
    req,
    res,
    {
      dispatchNumber: order.dispatchNumber,
      customerName: order.customerName,
      orderStatus: order.status,
      shipment: order.shipment,
      deliveryConfirmation: order.deliveryConfirmation ?? null,
    },
    'Shipment tracking retrieved',
  );
});

dispatchRouter.get('/:id', requirePermissions('dispatch:read'), (req, res, next) => {
  const id = param(req, 'id');
  const order = dbStore.data.dispatchOrders.find(
    (d) => d.id === id && d.organizationId === req.user!.organizationId,
  );
  if (!order) {
    next(notFound('Dispatch Order'));
    return;
  }
  sendSuccess(req, res, order, 'Dispatch order retrieved');
});

dispatchRouter.post(
  '/',
  requirePermissions('dispatch:write'),
  validateRequest({ body: createDispatchSchema }),
  async (req, res, next) => {
    try {
      assertWarehouseAccess(req, req.body.warehouseId);
      const created = await dbStore.withTransaction([`dispatch:${req.user!.organizationId}`], (db) => {
        for (const item of req.body.items) {
          if (item.productionBatchId) {
            const batch = db.batches.find((b) => b.id === item.productionBatchId);
            if (!batch) throw notFound(`Production Batch ${item.productionBatchId}`);
            const hasActiveHold = db.qualityHolds.some(
              (h) => h.productionBatchId === batch.id && h.status === 'ACTIVE',
            );
            if (batch.status === 'QUARANTINED' || batch.status === 'REJECTED' || hasActiveHold) {
              throw conflict(
                `Quality gate blocked: batch ${batch.batchNumber} is ${batch.status} or has an active Quality Hold`,
                'QUALITY_HOLD_BLOCKED',
              );
            }
          }
          if (item.lotId) {
            const lot = db.lots.find((l) => l.id === item.lotId);
            const lotHold = db.qualityHolds.some((h) => h.lotId === item.lotId && h.status === 'ACTIVE');
            if (lot?.status === 'QUARANTINED' || lotHold) {
              throw conflict(`Quality gate blocked: lot ${lot?.lotNumber ?? item.lotId} is quarantined`, 'QUALITY_HOLD_BLOCKED');
            }
          }
        }

        const now = new Date().toISOString();
        const order = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          warehouseId: req.body.warehouseId,
          dispatchNumber: `DSP-${new Date().getFullYear()}-${String(db.dispatchOrders.length + 1001)}`,
          customerName: req.body.customerName,
          destinationAddress: req.body.destinationAddress,
          status: 'READY' as const,
          createdById: req.user!.userId,
          dispatchedAt: null,
          items: (req.body.items as Array<{
            productId: string;
            materialId: string;
            productionBatchId?: string;
            lotId?: string;
            quantity: number;
          }>).map((i) => ({ id: uuidv4(), ...i })),
          shipment: null,
          deliveryConfirmation: null,
          createdAt: now,
          updatedAt: now,
        };
        db.dispatchOrders.unshift(order);
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'DISPATCH_ORDER_CREATED',
          entityType: 'DispatchOrder',
          entityId: order.id,
          requestId: req.requestId,
        });
        return order;
      });
      sendSuccess(req, res, created, 'Dispatch order created', 201);
    } catch (err) {
      next(err);
    }
  },
);

dispatchRouter.post(
  '/:id/ship',
  requirePermissions('dispatch:write'),
  validateRequest({ body: shipDispatchSchema }),
  async (req, res, next) => {
    try {
      const dispatchId = param(req, 'id');
      const existingOrder = dbStore.data.dispatchOrders.find(
        (d) => d.id === dispatchId && d.organizationId === req.user!.organizationId,
      );
      if (!existingOrder) throw notFound('Dispatch Order');
      assertWarehouseAccess(req, existingOrder.warehouseId);

      const lockKeys = [
        `dispatch:${existingOrder.id}`,
        ...existingOrder.items.map((i) => `bal:${i.materialId}:${existingOrder.warehouseId}`),
      ];

      const shipped = await dbStore.withTransaction(lockKeys, (db) => {
        const order = db.dispatchOrders.find((d) => d.id === dispatchId)!;
        if (order.status !== 'READY' && order.status !== 'DRAFT') {
          throw conflict(`Dispatch order cannot be shipped from status ${order.status}`, 'INVALID_STATE_TRANSITION');
        }

        const now = new Date().toISOString();

        for (const item of order.items) {
          if (item.productionBatchId) {
            const batch = db.batches.find((b) => b.id === item.productionBatchId);
            const activeHold = db.qualityHolds.some(
              (h) => h.productionBatchId === item.productionBatchId && h.status === 'ACTIVE',
            );
            if (!batch || batch.status === 'QUARANTINED' || batch.status === 'REJECTED' || activeHold) {
              throw conflict(
                `Quality gate blocked: batch ${batch?.batchNumber ?? item.productionBatchId} cannot be dispatched while on hold`,
                'QUALITY_HOLD_BLOCKED',
              );
            }
          }

          const balances = db.balances.filter(
            (b) =>
              b.materialId === item.materialId &&
              b.warehouseId === order.warehouseId &&
              (item.lotId ? b.lotId === item.lotId : true),
          );
          const avail = balances.reduce((acc, b) => addQty(acc, subQty(b.quantityOnHand, b.quantityReserved)), 0);
          if (avail < item.quantity) {
            throw conflict(
              `Insufficient finished goods stock for dispatch: available ${avail}, requested ${item.quantity}`,
              'INSUFFICIENT_AVAILABLE_STOCK',
            );
          }

          let rem = item.quantity;
          const mat = db.materials.find((m) => m.id === item.materialId)!;
          for (const bal of balances) {
            if (rem <= 0) break;
            const rowAvail = subQty(bal.quantityOnHand, bal.quantityReserved);
            if (rowAvail <= 0) continue;
            const take = Math.min(rowAvail, rem);
            bal.quantityOnHand = subQty(bal.quantityOnHand, take);
            bal.updatedAt = now;
            rem = subQty(rem, take);

            db.ledger.unshift({
              id: uuidv4(),
              organizationId: req.user!.organizationId,
              materialId: item.materialId,
              warehouseId: order.warehouseId,
              binId: bal.binId ?? null,
              lotId: bal.lotId ?? null,
              movementType: 'DISPATCH',
              quantity: take,
              uomId: mat.uomId,
              unitCost: bal.unitCost,
              referenceType: 'DISPATCH_ORDER',
              referenceId: order.id,
              reason: `Dispatched ${order.dispatchNumber} to ${order.customerName}`,
              performedById: req.user!.userId,
              occurredAt: now,
            });
          }
        }

        order.status = 'SHIPPED';
        order.dispatchedAt = now;
        order.updatedAt = now;
        order.shipment = {
          id: uuidv4(),
          carrierName: req.body.carrierName,
          trackingNumber: req.body.trackingNumber ?? `MOCK-SHP-${Math.floor(100000 + Math.random() * 900000)}`,
          providerType: 'SANDBOX_MOCK',
          status: 'IN_TRANSIT',
          shippedAt: now,
          estimatedDelivery: new Date(Date.now() + 3 * 86400_000).toISOString(),
          trackingEvents: [
            {
              id: uuidv4(),
              status: 'SHIPPED',
              location: 'Detroit Dispatch Dock',
              details: 'Sandbox carrier label generated and tendered',
              occurredAt: now,
            },
          ],
        };

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'DISPATCH_ORDER_SHIPPED',
          entityType: 'DispatchOrder',
          entityId: order.id,
          requestId: req.requestId,
          afterData: { trackingNumber: order.shipment.trackingNumber },
        });
        return order;
      });
      sendSuccess(req, res, shipped, 'Dispatch order shipped');
    } catch (err) {
      next(err);
    }
  },
);

dispatchRouter.post(
  '/:id/tracking-events',
  requirePermissions('dispatch:write'),
  validateRequest({ body: trackingEventSchema }),
  async (req, res, next) => {
    try {
      const dispatchId = param(req, 'id');
      const updated = await dbStore.withTransaction([`dispatch:${dispatchId}`], (db) => {
        const order = db.dispatchOrders.find(
          (d) => d.id === dispatchId && d.organizationId === req.user!.organizationId,
        );
        if (!order || !order.shipment) throw notFound('Shipment');

        const now = new Date().toISOString();
        order.shipment.status = req.body.status;
        if (req.body.status === 'IN_TRANSIT' && order.status === 'SHIPPED') {
          order.status = 'IN_TRANSIT';
        }
        order.shipment.trackingEvents.push({
          id: uuidv4(),
          status: req.body.status,
          location: req.body.location,
          details: req.body.details ?? null,
          occurredAt: now,
        });
        order.updatedAt = now;
        return order;
      });
      sendSuccess(req, res, updated, 'Tracking event appended', 201);
    } catch (err) {
      next(err);
    }
  },
);

dispatchRouter.post(
  '/:id/deliver',
  requirePermissions('dispatch:write'),
  validateRequest({ body: deliverSchema }),
  async (req, res, next) => {
    try {
      const deliverId = param(req, 'id');
      const delivered = await dbStore.withTransaction([`dispatch:${deliverId}`], (db) => {
        const order = db.dispatchOrders.find(
          (d) => d.id === deliverId && d.organizationId === req.user!.organizationId,
        );
        if (!order) throw notFound('Dispatch Order');
        if (!['SHIPPED', 'IN_TRANSIT'].includes(order.status)) {
          throw conflict(`Cannot confirm delivery for dispatch in status ${order.status}`, 'INVALID_STATE_TRANSITION');
        }
        const now = new Date().toISOString();
        order.status = 'DELIVERED';
        order.updatedAt = now;
        if (order.shipment) {
          order.shipment.status = 'DELIVERED';
          order.shipment.trackingEvents.push({
            id: uuidv4(),
            status: 'DELIVERED',
            location: order.destinationAddress,
            details: `Signed by ${req.body.receivedBy}`,
            occurredAt: now,
          });
        }
        order.deliveryConfirmation = {
          id: uuidv4(),
          receivedBy: req.body.receivedBy,
          signedAt: now,
          notes: req.body.notes ?? null,
        };
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'DISPATCH_DELIVERY_CONFIRMED',
          entityType: 'DispatchOrder',
          entityId: order.id,
          requestId: req.requestId,
        });
        return order;
      });
      sendSuccess(req, res, delivered, 'Delivery confirmed');
    } catch (err) {
      next(err);
    }
  },
);
