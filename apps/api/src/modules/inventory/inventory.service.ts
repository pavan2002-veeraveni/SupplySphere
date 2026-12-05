import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../../database/store.js';
import { addQty, subQty } from '../../utils/decimal.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { recordAudit } from '../audit/audit.service.js';

export const inventoryService = {
  getBalances(organizationId: string, filters: { materialId?: string; warehouseId?: string; lowStockOnly?: boolean }) {
    const materialsMap = new Map(
      dbStore.data.materials.filter((m) => m.organizationId === organizationId).map((m) => [m.id, m]),
    );
    const warehouseMap = new Map(
      dbStore.data.warehouses.filter((w) => w.organizationId === organizationId).map((w) => [w.id, w]),
    );

    let rows = dbStore.data.balances
      .filter((b) => materialsMap.has(b.materialId) && warehouseMap.has(b.warehouseId))
      .map((b) => {
        const mat = materialsMap.get(b.materialId)!;
        const wh = warehouseMap.get(b.warehouseId)!;
        const availableQty = subQty(b.quantityOnHand, b.quantityReserved);
        return {
          ...b,
          availableQty,
          materialSku: mat.sku,
          materialName: mat.name,
          reorderPoint: mat.reorderPoint,
          safetyStock: mat.safetyStock,
          warehouseCode: wh.code,
          warehouseName: wh.name,
          isLowStock: availableQty <= mat.reorderPoint,
        };
      });

    if (filters.materialId) rows = rows.filter((r) => r.materialId === filters.materialId);
    if (filters.warehouseId) rows = rows.filter((r) => r.warehouseId === filters.warehouseId);
    if (filters.lowStockOnly) rows = rows.filter((r) => r.isLowStock);
    return rows;
  },

  getLedger(organizationId: string, filters: { materialId?: string; warehouseId?: string; movementType?: string }) {
    let entries = dbStore.data.ledger.filter((l) => l.organizationId === organizationId);
    if (filters.materialId) entries = entries.filter((l) => l.materialId === filters.materialId);
    if (filters.warehouseId) entries = entries.filter((l) => l.warehouseId === filters.warehouseId);
    if (filters.movementType) entries = entries.filter((l) => l.movementType === filters.movementType);
    return entries;
  },

  async adjustStock(
    organizationId: string,
    actorId: string,
    input: {
      warehouseId: string;
      materialId: string;
      binId?: string;
      lotId?: string;
      quantityDelta: number;
      reason: string;
      idempotencyKey?: string;
    },
    requestId?: string,
  ) {
    const lockKey = `bal:${input.materialId}:${input.warehouseId}`;
    return dbStore.withTransaction([lockKey], (db) => {
      const mat = db.materials.find((m) => m.id === input.materialId && m.organizationId === organizationId);
      if (!mat) throw notFound('Material');
      const wh = db.warehouses.find((w) => w.id === input.warehouseId && w.organizationId === organizationId);
      if (!wh) throw notFound('Warehouse');

      let bal = db.balances.find(
        (b) =>
          b.materialId === input.materialId &&
          b.warehouseId === input.warehouseId &&
          (input.lotId ? b.lotId === input.lotId : true),
      );

      const now = new Date().toISOString();
      if (!bal) {
        if (input.quantityDelta < 0) {
          throw badRequest('Negative stock adjustment cannot create negative balance');
        }
        bal = {
          id: uuidv4(),
          materialId: input.materialId,
          warehouseId: input.warehouseId,
          binId: input.binId ?? null,
          lotId: input.lotId ?? null,
          quantityOnHand: 0,
          quantityReserved: 0,
          unitCost: mat.standardCost,
          updatedAt: now,
        };
        db.balances.push(bal);
      }

      const nextOnHand = addQty(bal.quantityOnHand, input.quantityDelta);
      if (nextOnHand < 0) {
        throw badRequest(
          `Negative stock prevented: current on-hand ${bal.quantityOnHand}, delta ${input.quantityDelta}`,
        );
      }
      if (nextOnHand < bal.quantityReserved) {
        throw badRequest(
          `Adjustment would drop on-hand (${nextOnHand}) below reserved quantity (${bal.quantityReserved})`,
        );
      }

      bal.quantityOnHand = nextOnHand;
      bal.updatedAt = now;

      const adjId = uuidv4();
      db.stockAdjustments.unshift({
        id: adjId,
        organizationId,
        warehouseId: input.warehouseId,
        materialId: input.materialId,
        binId: input.binId ?? bal.binId ?? null,
        lotId: input.lotId ?? bal.lotId ?? null,
        adjustmentType: input.quantityDelta > 0 ? 'INCREASE' : 'DECREASE',
        quantityDelta: input.quantityDelta,
        reason: input.reason,
        createdById: actorId,
        approvedById: actorId,
        createdAt: now,
      });

      const ledgerEntry = {
        id: uuidv4(),
        organizationId,
        materialId: input.materialId,
        warehouseId: input.warehouseId,
        binId: input.binId ?? bal.binId ?? null,
        lotId: input.lotId ?? bal.lotId ?? null,
        movementType: input.quantityDelta > 0 ? ('ADJUSTMENT_IN' as const) : ('ADJUSTMENT_OUT' as const),
        quantity: Math.abs(input.quantityDelta),
        uomId: mat.uomId,
        unitCost: bal.unitCost,
        referenceType: 'STOCK_ADJUSTMENT',
        referenceId: adjId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey ?? null,
        performedById: actorId,
        occurredAt: now,
      };
      db.ledger.unshift(ledgerEntry);

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'INVENTORY_ADJUSTED',
        entityType: 'InventoryBalance',
        entityId: bal.id,
        requestId,
        afterData: { quantityDelta: input.quantityDelta, newOnHand: bal.quantityOnHand, reason: input.reason },
      });

      return { balance: bal, ledgerEntry };
    });
  },

  async transferStock(
    organizationId: string,
    actorId: string,
    input: {
      fromWarehouseId: string;
      toWarehouseId: string;
      items: Array<{ materialId: string; fromBinId?: string; toBinId?: string; lotId?: string; quantity: number }>;
    },
    requestId?: string,
  ) {
    if (input.fromWarehouseId === input.toWarehouseId) {
      throw badRequest('Source and destination warehouses must be different');
    }

    const lockKeys = input.items.flatMap((i) => [
      `bal:${i.materialId}:${input.fromWarehouseId}`,
      `bal:${i.materialId}:${input.toWarehouseId}`,
    ]);

    return dbStore.withTransaction(lockKeys, (db) => {
      const fromWh = db.warehouses.find((w) => w.id === input.fromWarehouseId && w.organizationId === organizationId);
      const toWh = db.warehouses.find((w) => w.id === input.toWarehouseId && w.organizationId === organizationId);
      if (!fromWh || !toWh) throw notFound('Warehouse');

      const now = new Date().toISOString();
      const transferId = uuidv4();
      const transferNumber = `TRF-${new Date().getFullYear()}-${String(db.transfers.length + 101)}`;

      for (const item of input.items) {
        const mat = db.materials.find((m) => m.id === item.materialId && m.organizationId === organizationId);
        if (!mat) throw notFound(`Material ${item.materialId}`);

        const srcBal = db.balances.find(
          (b) =>
            b.materialId === item.materialId &&
            b.warehouseId === input.fromWarehouseId &&
            (item.lotId ? b.lotId === item.lotId : true),
        );
        if (!srcBal) throw badRequest(`No stock balance in source warehouse for material ${mat.sku}`);

        const available = subQty(srcBal.quantityOnHand, srcBal.quantityReserved);
        if (available < item.quantity) {
          throw badRequest(
            `Insufficient available stock for transfer of ${mat.sku}: available ${available}, requested ${item.quantity}`,
          );
        }

        srcBal.quantityOnHand = subQty(srcBal.quantityOnHand, item.quantity);
        srcBal.updatedAt = now;

        let dstBal = db.balances.find(
          (b) =>
            b.materialId === item.materialId &&
            b.warehouseId === input.toWarehouseId &&
            (b.lotId ?? null) === (srcBal.lotId ?? null),
        );
        if (!dstBal) {
          dstBal = {
            id: uuidv4(),
            materialId: item.materialId,
            warehouseId: input.toWarehouseId,
            binId: item.toBinId ?? toWh.bins[0]?.id ?? null,
            lotId: srcBal.lotId ?? null,
            quantityOnHand: 0,
            quantityReserved: 0,
            unitCost: srcBal.unitCost,
            updatedAt: now,
          };
          db.balances.push(dstBal);
        }
        dstBal.quantityOnHand = addQty(dstBal.quantityOnHand, item.quantity);
        dstBal.updatedAt = now;

        db.ledger.unshift(
          {
            id: uuidv4(),
            organizationId,
            materialId: item.materialId,
            warehouseId: input.fromWarehouseId,
            binId: item.fromBinId ?? srcBal.binId ?? null,
            lotId: srcBal.lotId ?? null,
            movementType: 'TRANSFER_OUT',
            quantity: item.quantity,
            uomId: mat.uomId,
            unitCost: srcBal.unitCost,
            referenceType: 'STOCK_TRANSFER',
            referenceId: transferId,
            reason: `Transfer ${transferNumber} to ${toWh.code}`,
            performedById: actorId,
            occurredAt: now,
          },
          {
            id: uuidv4(),
            organizationId,
            materialId: item.materialId,
            warehouseId: input.toWarehouseId,
            binId: item.toBinId ?? dstBal.binId ?? null,
            lotId: srcBal.lotId ?? null,
            movementType: 'TRANSFER_IN',
            quantity: item.quantity,
            uomId: mat.uomId,
            unitCost: srcBal.unitCost,
            referenceType: 'STOCK_TRANSFER',
            referenceId: transferId,
            reason: `Transfer ${transferNumber} from ${fromWh.code}`,
            performedById: actorId,
            occurredAt: now,
          },
        );
      }

      const transfer = {
        id: transferId,
        organizationId,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        transferNumber,
        status: 'COMPLETED' as const,
        createdById: actorId,
        completedAt: now,
        items: input.items.map((i) => ({ id: uuidv4(), ...i })),
        createdAt: now,
        updatedAt: now,
      };
      db.transfers.unshift(transfer);

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'STOCK_TRANSFER_COMPLETED',
        entityType: 'StockTransfer',
        entityId: transfer.id,
        requestId,
        afterData: { transferNumber, from: fromWh.code, to: toWh.code },
      });

      return transfer;
    });
  },
};
