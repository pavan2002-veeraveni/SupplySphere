import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../../database/store.js';
import type { GoodsReceiptRecord } from '../../database/types.js';
import { addQty, subQty } from '../../utils/decimal.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { createNotification, recordAudit } from '../audit/audit.service.js';

export const goodsReceiptsService = {
  list(organizationId: string) {
    return dbStore.data.goodsReceipts.filter((g) => g.organizationId === organizationId);
  },

  async create(
    organizationId: string,
    actorId: string,
    input: {
      purchaseOrderId: string;
      warehouseId: string;
      notes?: string;
      items: Array<{
        poItemId: string;
        binId?: string;
        lotNumber: string;
        acceptedQty: number;
        rejectedQty?: number;
        rejectionReason?: string;
      }>;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`po:${input.purchaseOrderId}`, `wh:${input.warehouseId}`], (db) => {
      const po = db.purchaseOrders.find((p) => p.id === input.purchaseOrderId && p.organizationId === organizationId);
      if (!po) throw notFound('Purchase Order');

      if (!['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(po.status)) {
        throw conflict(`Cannot receive goods against PO in status ${po.status}`, 'INVALID_STATE_TRANSITION');
      }

      const wh = db.warehouses.find((w) => w.id === input.warehouseId && w.organizationId === organizationId);
      if (!wh) throw notFound('Warehouse');

      const grnId = uuidv4();
      const grnItems = input.items.map((item) => {
        const poItem = po.items.find((pi) => pi.id === item.poItemId);
        if (!poItem) throw notFound(`Purchase Order Item ${item.poItemId}`);

        const totalReceivedNow = addQty(item.acceptedQty, item.rejectedQty ?? 0);
        if (totalReceivedNow <= 0) {
          throw badRequest('Accepted + rejected quantity must be greater than zero');
        }
        const outstanding = subQty(poItem.orderedQty, poItem.receivedQty);
        if (totalReceivedNow > outstanding) {
          throw badRequest(
            `Over-receipt prevented: attempting to receive ${totalReceivedNow} units, but only ${outstanding} remain open on PO item`,
          );
        }

        return {
          id: uuidv4(),
          goodsReceiptId: grnId,
          poItemId: poItem.id,
          materialId: poItem.materialId,
          binId: item.binId ?? wh.bins[0]?.id ?? null,
          lotNumber: item.lotNumber,
          receivedQty: totalReceivedNow,
          acceptedQty: item.acceptedQty,
          rejectedQty: item.rejectedQty ?? 0,
          rejectionReason: item.rejectionReason ?? null,
        };
      });

      const now = new Date().toISOString();
      const grn: GoodsReceiptRecord = {
        id: grnId,
        organizationId,
        purchaseOrderId: po.id,
        warehouseId: wh.id,
        receiptNumber: `GRN-${new Date().getFullYear()}-${String(db.goodsReceipts.length + 2001)}`,
        status: 'DRAFT',
        receivedById: actorId,
        notes: input.notes ?? null,
        items: grnItems,
        createdAt: now,
        updatedAt: now,
      };
      db.goodsReceipts.unshift(grn);
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'GOODS_RECEIPT_CREATED',
        entityType: 'GoodsReceipt',
        entityId: grn.id,
        requestId,
        afterData: { receiptNumber: grn.receiptNumber, poId: po.id },
      });
      return grn;
    });
  },

  async post(
    organizationId: string,
    actorId: string,
    grnId: string,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    const endpoint = `/api/v1/goods-receipts/${grnId}/post`;

    return dbStore.withTransaction([`grn:${grnId}`], (db) => {
      if (idempotencyKey) {
        const existingIdemp = db.idempotencyRecords.find(
          (r) => r.key === idempotencyKey && r.endpoint === endpoint,
        );
        if (existingIdemp) {
          return existingIdemp.responseBody as GoodsReceiptRecord;
        }
      }

      const grn = db.goodsReceipts.find((g) => g.id === grnId && g.organizationId === organizationId);
      if (!grn) throw notFound('Goods Receipt');
      if (grn.status === 'POSTED') {
        throw conflict('Goods receipt has already been posted', 'IDEMPOTENCY_CONFLICT');
      }

      const po = db.purchaseOrders.find((p) => p.id === grn.purchaseOrderId);
      if (!po) throw notFound('Purchase Order');

      const now = new Date().toISOString();

      for (const item of grn.items) {
        const poItem = po.items.find((pi) => pi.id === item.poItemId);
        if (!poItem) throw notFound(`PO Item ${item.poItemId}`);

        const outstanding = subQty(poItem.orderedQty, poItem.receivedQty);
        if (item.receivedQty > outstanding) {
          throw badRequest(
            `Cannot post receipt: quantity ${item.receivedQty} exceeds remaining PO quantity ${outstanding}`,
          );
        }

        poItem.receivedQty = addQty(poItem.receivedQty, item.acceptedQty);
        poItem.rejectedQty = addQty(poItem.rejectedQty, item.rejectedQty);

        if (item.acceptedQty > 0) {
          // Create or reuse InventoryLot
          let lot = db.lots.find((l) => l.lotNumber === item.lotNumber);
          if (!lot) {
            lot = {
              id: uuidv4(),
              materialId: item.materialId,
              lotNumber: item.lotNumber,
              supplierId: po.supplierId,
              goodsReceiptItemId: item.id,
              status: 'ACTIVE',
              createdAt: now,
            };
            db.lots.push(lot);
          }

          // Update inventory balance
          let bal = db.balances.find(
            (b) =>
              b.materialId === item.materialId &&
              b.warehouseId === grn.warehouseId &&
              (b.lotId ?? null) === lot!.id,
          );
          if (!bal) {
            bal = {
              id: uuidv4(),
              materialId: item.materialId,
              warehouseId: grn.warehouseId,
              binId: item.binId ?? null,
              lotId: lot.id,
              quantityOnHand: 0,
              quantityReserved: 0,
              unitCost: poItem.unitPrice,
              updatedAt: now,
            };
            db.balances.push(bal);
          }
          bal.quantityOnHand = addQty(bal.quantityOnHand, item.acceptedQty);
          bal.unitCost = poItem.unitPrice;
          bal.updatedAt = now;

          // Append immutable inventory ledger movement
          db.ledger.unshift({
            id: uuidv4(),
            organizationId,
            materialId: item.materialId,
            warehouseId: grn.warehouseId,
            binId: item.binId ?? null,
            lotId: lot.id,
            movementType: 'RECEIPT',
            quantity: item.acceptedQty,
            uomId: poItem.uomId,
            unitCost: poItem.unitPrice,
            referenceType: 'GOODS_RECEIPT',
            referenceId: grn.id,
            reason: `Posted ${grn.receiptNumber} against ${po.poNumber}`,
            idempotencyKey: idempotencyKey ? `${idempotencyKey}:${item.id}` : `grn:${grn.id}:${item.id}`,
            performedById: actorId,
            occurredAt: now,
          });
        }

        if (item.rejectedQty > 0) {
          createNotification(
            db,
            organizationId,
            `Goods Receipt Rejection: ${grn.receiptNumber}`,
            `${item.rejectedQty} units rejected on ${po.poNumber}: ${item.rejectionReason ?? 'Quality defect'}`,
            'WARNING',
          );
        }
      }

      // Update PO status
      const allReceived = po.items.every((pi) => pi.receivedQty >= pi.orderedQty);
      const anyReceived = po.items.some((pi) => pi.receivedQty > 0);
      const prevPoStatus = po.status;
      po.status = allReceived ? 'RECEIVED' : anyReceived ? 'PARTIALLY_RECEIVED' : po.status;
      if (po.status !== prevPoStatus) {
        po.statusHistory.push({
          id: uuidv4(),
          fromStatus: prevPoStatus,
          toStatus: po.status,
          changedById: actorId,
          reason: `Goods receipt ${grn.receiptNumber} posted`,
          changedAt: now,
        });
      }

      grn.status = 'POSTED';
      grn.postedAt = now;
      grn.idempotencyKey = idempotencyKey ?? null;
      grn.updatedAt = now;

      if (idempotencyKey) {
        db.idempotencyRecords.push({
          key: idempotencyKey,
          endpoint,
          actorId,
          statusCode: 200,
          responseBody: structuredClone(grn),
          createdAt: now,
        });
      }

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'GOODS_RECEIPT_POSTED',
        entityType: 'GoodsReceipt',
        entityId: grn.id,
        requestId,
        afterData: { receiptNumber: grn.receiptNumber, poStatus: po.status },
      });

      return grn;
    });
  },
};
