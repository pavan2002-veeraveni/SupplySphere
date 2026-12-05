import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../../database/store.js';
import type { BomVersionRecord, WorkOrderRecord, WorkOrderStatus } from '../../database/types.js';
import { addQty, mulQty, subQty } from '../../utils/decimal.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { recordAudit } from '../audit/audit.service.js';

const VALID_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  DRAFT: ['PLANNED', 'MATERIAL_CHECK', 'CANCELLED'],
  PLANNED: ['MATERIAL_CHECK', 'RELEASED', 'CANCELLED'],
  MATERIAL_CHECK: ['RELEASED', 'ON_HOLD', 'CANCELLED'],
  RELEASED: ['IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'ON_HOLD', 'FAILED'],
  ON_HOLD: ['IN_PROGRESS', 'RELEASED', 'CANCELLED', 'FAILED'],
  COMPLETED: [],
  CANCELLED: [],
  FAILED: [],
};

function findBomVersion(organizationId: string, bomVersionId: string): BomVersionRecord | undefined {
  for (const hdr of dbStore.data.bomHeaders) {
    if (hdr.organizationId !== organizationId) continue;
    const ver = hdr.versions.find((v) => v.id === bomVersionId);
    if (ver) return ver;
  }
  return undefined;
}

export const workOrdersService = {
  list(organizationId: string) {
    return dbStore.data.workOrders.filter((w) => w.organizationId === organizationId);
  },

  getById(organizationId: string, id: string) {
    const wo = dbStore.data.workOrders.find((w) => w.id === id && w.organizationId === organizationId);
    if (!wo) throw notFound('Work Order');
    const reservations = dbStore.data.reservations.filter((r) => r.workOrderId === wo.id);
    const batches = dbStore.data.batches.filter((b) => b.workOrderId === wo.id);
    const consumptions = dbStore.data.consumptions.filter((c) => c.workOrderId === wo.id);
    return { ...wo, reservations, batches, consumptions };
  },

  async create(
    organizationId: string,
    actorId: string,
    input: {
      plantId: string;
      warehouseId: string;
      productId: string;
      bomVersionId: string;
      plannedQty: number;
      priority?: number;
      scheduledStart?: string;
      scheduledEnd?: string;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`wo:org:${organizationId}`], (db) => {
      const product = db.products.find((p) => p.id === input.productId && p.organizationId === organizationId);
      if (!product) throw notFound('Product');

      const bomVer = findBomVersion(organizationId, input.bomVersionId);
      if (!bomVer) throw notFound('BOM Version');
      if (bomVer.status !== 'APPROVED') {
        throw badRequest(
          `Work orders must reference an APPROVED BOM version (version ${bomVer.versionNumber} is ${bomVer.status})`,
          [],
          'INVALID_STATE_TRANSITION',
        );
      }

      const now = new Date().toISOString();
      const wo: WorkOrderRecord = {
        id: uuidv4(),
        organizationId,
        plantId: input.plantId,
        warehouseId: input.warehouseId,
        workOrderNumber: `WO-${new Date().getFullYear()}-${String(db.workOrders.length + 1001)}`,
        productId: input.productId,
        bomVersionId: input.bomVersionId,
        plannedQty: input.plannedQty,
        producedQty: 0,
        scrapQty: 0,
        status: 'PLANNED',
        priority: input.priority ?? 3,
        scheduledStart: input.scheduledStart ?? null,
        scheduledEnd: input.scheduledEnd ?? null,
        createdById: actorId,
        createdAt: now,
        updatedAt: now,
      };
      db.workOrders.unshift(wo);

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'WORK_ORDER_CREATED',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
        afterData: { workOrderNumber: wo.workOrderNumber, plannedQty: wo.plannedQty, bomVersionId: wo.bomVersionId },
      });
      return wo;
    });
  },

  /**
   * CRITICAL CAPSTONE REQUIREMENT:
   * Atomic, concurrency-safe material reservation preventing over-allocation across competing Work Orders.
   * Acquires deterministic locks on `(materialId, warehouseId)` and validates `onHand - reserved >= required`.
   */
  async reserveMaterials(
    organizationId: string,
    actorId: string,
    workOrderId: string,
    customItems?: Array<{ materialId: string; warehouseId: string; quantity: number }>,
    idempotencyKey?: string,
    requestId?: string,
  ) {
    const initialWo = dbStore.data.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
    if (!initialWo) throw notFound('Work Order');

    const bomVer = findBomVersion(organizationId, initialWo.bomVersionId);
    if (!bomVer) throw notFound('BOM Version');

    const reqLines =
      customItems ??
      bomVer.components.map((comp) => ({
        materialId: comp.materialId,
        warehouseId: initialWo.warehouseId,
        quantity: mulQty(initialWo.plannedQty, mulQty(comp.quantityPerUnit, 1 + comp.scrapFactor)),
      }));

    // Deterministic lock ordering across all balance rows + work order
    const lockKeys = [
      `wo:${workOrderId}`,
      ...reqLines.map((l) => `bal:${l.materialId}:${l.warehouseId}`),
    ];

    const endpoint = `/api/v1/work-orders/${workOrderId}/reservations`;

    return dbStore.withTransaction(lockKeys, (db) => {
      if (idempotencyKey) {
        const prev = db.idempotencyRecords.find((r) => r.key === idempotencyKey && r.endpoint === endpoint);
        if (prev) return prev.responseBody;
      }

      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId)!;
      if (['CANCELLED', 'COMPLETED', 'FAILED'].includes(wo.status)) {
        throw conflict(`Cannot reserve materials for Work Order in status ${wo.status}`, 'INVALID_STATE_TRANSITION');
      }

      const now = new Date().toISOString();
      const createdReservations = [];

      for (const line of reqLines) {
        const matchingBalances = db.balances.filter(
          (b) => b.materialId === line.materialId && b.warehouseId === line.warehouseId,
        );
        const totalOnHand = matchingBalances.reduce((acc, b) => addQty(acc, b.quantityOnHand), 0);
        const totalReserved = matchingBalances.reduce((acc, b) => addQty(acc, b.quantityReserved), 0);
        const totalAvailable = subQty(totalOnHand, totalReserved);

        if (totalAvailable < line.quantity) {
          const mat = db.materials.find((m) => m.id === line.materialId);
          recordAudit(db, {
            organizationId,
            actorId,
            action: 'MATERIAL_RESERVATION_FAILED_INSUFFICIENT_STOCK',
            entityType: 'WorkOrder',
            entityId: wo.id,
            requestId,
            metadata: {
              materialId: line.materialId,
              sku: mat?.sku,
              requestedQty: line.quantity,
              availableQty: totalAvailable,
            },
          });
          throw conflict(
            `Insufficient available stock for ${mat?.sku ?? line.materialId}: requested ${line.quantity}, available ${totalAvailable}`,
            'INSUFFICIENT_AVAILABLE_STOCK',
            [{ materialId: line.materialId, requested: line.quantity, available: totalAvailable }],
          );
        }

        // Allocate across matching balance rows atomically
        let remainingToReserve = line.quantity;
        for (const bal of matchingBalances) {
          if (remainingToReserve <= 0) break;
          const rowAvail = subQty(bal.quantityOnHand, bal.quantityReserved);
          if (rowAvail <= 0) continue;
          const take = Math.min(rowAvail, remainingToReserve);
          bal.quantityReserved = addQty(bal.quantityReserved, take);
          bal.updatedAt = now;
          remainingToReserve = subQty(remainingToReserve, take);
        }

        const existingRes = db.reservations.find(
          (r) => r.workOrderId === wo.id && r.materialId === line.materialId && r.status === 'RESERVED',
        );
        if (existingRes) {
          existingRes.reservedQty = addQty(existingRes.reservedQty, line.quantity);
          existingRes.requiredQty = addQty(existingRes.requiredQty, line.quantity);
          existingRes.updatedAt = now;
          createdReservations.push(existingRes);
        } else {
          const resRec = {
            id: uuidv4(),
            workOrderId: wo.id,
            materialId: line.materialId,
            warehouseId: line.warehouseId,
            requiredQty: line.quantity,
            reservedQty: line.quantity,
            issuedQty: 0,
            consumedQty: 0,
            status: 'RESERVED' as const,
            idempotencyKey: idempotencyKey ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.reservations.push(resRec);
          createdReservations.push(resRec);
        }
      }

      if (idempotencyKey) {
        db.idempotencyRecords.push({
          key: idempotencyKey,
          endpoint,
          actorId,
          statusCode: 201,
          responseBody: structuredClone(createdReservations),
          createdAt: now,
        });
      }

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'MATERIAL_RESERVED',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
        afterData: { reservationsCount: createdReservations.length },
      });
      return createdReservations;
    });
  },

  async releaseWorkOrder(organizationId: string, actorId: string, workOrderId: string, requestId?: string) {
    // First reserve required BOM materials atomically if not yet reserved, then transition to RELEASED
    const woInitial = dbStore.data.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
    if (!woInitial) throw notFound('Work Order');

    const bomVer = findBomVersion(organizationId, woInitial.bomVersionId);
    if (!bomVer || bomVer.status !== 'APPROVED') {
      throw conflict('Work Order requires an APPROVED BOM version before release', 'INVALID_STATE_TRANSITION');
    }

    const existingReservations = dbStore.data.reservations.filter(
      (r) => r.workOrderId === workOrderId && r.status !== 'RELEASED',
    );
    if (existingReservations.length === 0) {
      await this.reserveMaterials(organizationId, actorId, workOrderId, undefined, undefined, requestId);
    }

    return dbStore.withTransaction([`wo:${workOrderId}`], (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId)!;
      if (!VALID_TRANSITIONS[wo.status].includes('RELEASED')) {
        throw conflict(`Cannot release Work Order from status ${wo.status}`, 'INVALID_STATE_TRANSITION');
      }

      // Verify all BOM components have active reservations covering planned qty
      for (const comp of bomVer.components) {
        const needed = mulQty(wo.plannedQty, mulQty(comp.quantityPerUnit, 1 + comp.scrapFactor));
        const res = db.reservations.find(
          (r) => r.workOrderId === wo.id && r.materialId === comp.materialId && r.status !== 'RELEASED',
        );
        if (!res || res.reservedQty < needed) {
          throw conflict(
            `Work Order cannot be released: missing reserved stock for material ${comp.materialId}`,
            'INSUFFICIENT_AVAILABLE_STOCK',
          );
        }
      }

      wo.status = 'RELEASED';
      wo.updatedAt = new Date().toISOString();
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'WORK_ORDER_RELEASED',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
      });
      return wo;
    });
  },

  async startWorkOrder(organizationId: string, actorId: string, workOrderId: string, requestId?: string) {
    return dbStore.withTransaction([`wo:${workOrderId}`], (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
      if (!wo) throw notFound('Work Order');
      if (!VALID_TRANSITIONS[wo.status].includes('IN_PROGRESS')) {
        throw conflict(`Cannot start Work Order from status ${wo.status}`, 'INVALID_STATE_TRANSITION');
      }
      const now = new Date().toISOString();
      wo.status = 'IN_PROGRESS';
      wo.actualStart = wo.actualStart ?? now;
      wo.updatedAt = now;

      let batch = db.batches.find((b) => b.workOrderId === wo.id);
      if (!batch) {
        batch = {
          id: uuidv4(),
          organizationId,
          workOrderId: wo.id,
          batchNumber: `BATCH-${new Date().getFullYear()}-${String(db.batches.length + 101)}`,
          status: 'IN_PROGRESS',
          outputQty: 0,
          scrapQty: 0,
          startedAt: now,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        db.batches.push(batch);
      }

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'WORK_ORDER_STARTED',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
        afterData: { batchNumber: batch.batchNumber },
      });
      return { workOrder: wo, batch };
    });
  },

  async issueMaterials(
    organizationId: string,
    actorId: string,
    workOrderId: string,
    items: Array<{ materialId: string; warehouseId: string; lotId?: string; quantity: number }>,
    requestId?: string,
  ) {
    const lockKeys = [
      `wo:${workOrderId}`,
      ...items.map((i) => `bal:${i.materialId}:${i.warehouseId}`),
    ];

    return dbStore.withTransaction(lockKeys, (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
      if (!wo) throw notFound('Work Order');
      if (!['RELEASED', 'IN_PROGRESS'].includes(wo.status)) {
        throw conflict(`Materials can only be issued for RELEASED or IN_PROGRESS work orders`, 'INVALID_STATE_TRANSITION');
      }

      const batch = db.batches.find((b) => b.workOrderId === wo.id) ?? null;
      const now = new Date().toISOString();
      const consumptions = [];

      for (const item of items) {
        const res = db.reservations.find(
          (r) => r.workOrderId === wo.id && r.materialId === item.materialId && r.status !== 'RELEASED',
        );
        if (!res) {
          throw badRequest(`No active reservation for material ${item.materialId} on Work Order ${wo.workOrderNumber}`);
        }

        const remainingReserved = subQty(res.reservedQty, res.issuedQty);
        if (item.quantity > remainingReserved) {
          throw badRequest(
            `Material consumption/issue (${item.quantity}) exceeds authorized reserved quantity (${remainingReserved})`,
          );
        }

        const matchingBalances = db.balances.filter(
          (b) =>
            b.materialId === item.materialId &&
            b.warehouseId === item.warehouseId &&
            (item.lotId ? b.lotId === item.lotId : true),
        );
        const totalOnHand = matchingBalances.reduce((acc, b) => addQty(acc, b.quantityOnHand), 0);
        if (totalOnHand < item.quantity) {
          throw conflict('On-hand stock insufficient for material issue', 'INSUFFICIENT_AVAILABLE_STOCK');
        }

        let remainingToIssue = item.quantity;
        let usedLotId = item.lotId ?? null;
        const mat = db.materials.find((m) => m.id === item.materialId)!;

        for (const bal of matchingBalances) {
          if (remainingToIssue <= 0) break;
          if (bal.quantityOnHand <= 0) continue;
          const take = Math.min(bal.quantityOnHand, remainingToIssue);
          const unreserve = Math.min(bal.quantityReserved, take);
          bal.quantityOnHand = subQty(bal.quantityOnHand, take);
          bal.quantityReserved = subQty(bal.quantityReserved, unreserve);
          bal.updatedAt = now;
          usedLotId = usedLotId ?? bal.lotId ?? null;
          remainingToIssue = subQty(remainingToIssue, take);

          db.ledger.unshift({
            id: uuidv4(),
            organizationId,
            materialId: item.materialId,
            warehouseId: item.warehouseId,
            binId: bal.binId ?? null,
            lotId: bal.lotId ?? null,
            movementType: 'ISSUE',
            quantity: take,
            uomId: mat.uomId,
            unitCost: bal.unitCost,
            referenceType: 'WORK_ORDER',
            referenceId: wo.id,
            reason: `Issued to ${wo.workOrderNumber}`,
            performedById: actorId,
            occurredAt: now,
          });
        }

        res.issuedQty = addQty(res.issuedQty, item.quantity);
        res.consumedQty = addQty(res.consumedQty, item.quantity);
        res.status = res.issuedQty >= res.reservedQty ? 'ISSUED' : 'PARTIALLY_ISSUED';
        res.updatedAt = now;

        const cons = {
          id: uuidv4(),
          workOrderId: wo.id,
          productionBatchId: batch?.id ?? null,
          materialReservationId: res.id,
          materialId: item.materialId,
          warehouseId: item.warehouseId,
          lotId: usedLotId,
          issuedQty: item.quantity,
          consumedQty: item.quantity,
          returnedQty: 0,
          performedById: actorId,
          consumedAt: now,
        };
        db.consumptions.push(cons);
        consumptions.push(cons);
      }

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'MATERIAL_ISSUED_TO_WORK_ORDER',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
        afterData: { issuedLines: consumptions.length },
      });

      return consumptions;
    });
  },

  async completeWorkOrder(
    organizationId: string,
    actorId: string,
    workOrderId: string,
    input: { outputQty: number; scrapQty: number; binId?: string; batchNumber?: string },
    requestId?: string,
  ) {
    const woInitial = dbStore.data.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
    if (!woInitial) throw notFound('Work Order');
    const product = dbStore.data.products.find((p) => p.id === woInitial.productId);
    const fgMaterialId = product?.materialId;

    return dbStore.withTransaction(
      [`wo:${workOrderId}`, ...(fgMaterialId ? [`bal:${fgMaterialId}:${woInitial.warehouseId}`] : [])],
      (db) => {
        const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId)!;
        if (!VALID_TRANSITIONS[wo.status].includes('COMPLETED')) {
          throw conflict(`Cannot complete Work Order from status ${wo.status}`, 'INVALID_STATE_TRANSITION');
        }

        const now = new Date().toISOString();
        wo.producedQty = input.outputQty;
        wo.scrapQty = input.scrapQty;
        wo.status = 'COMPLETED';
        wo.actualEnd = now;
        wo.updatedAt = now;

        let batch = db.batches.find((b) => b.workOrderId === wo.id);
        if (!batch) {
          batch = {
            id: uuidv4(),
            organizationId,
            workOrderId: wo.id,
            batchNumber: input.batchNumber ?? `BATCH-${new Date().getFullYear()}-${String(db.batches.length + 101)}`,
            status: 'COMPLETED',
            outputQty: input.outputQty,
            scrapQty: input.scrapQty,
            startedAt: wo.actualStart ?? now,
            completedAt: now,
            createdAt: now,
            updatedAt: now,
          };
          db.batches.push(batch);
        } else {
          batch.status = 'COMPLETED';
          batch.outputQty = input.outputQty;
          batch.scrapQty = input.scrapQty;
          batch.completedAt = now;
          batch.updatedAt = now;
        }

        // Credit finished goods inventory + lot + ledger if product links to a material
        if (fgMaterialId && input.outputQty > 0) {
          const mat = db.materials.find((m) => m.id === fgMaterialId)!;
          const lot = {
            id: uuidv4(),
            materialId: fgMaterialId,
            lotNumber: `LOT-${batch.batchNumber}`,
            productionBatchId: batch.id,
            manufacturedAt: now,
            status: 'ACTIVE',
            createdAt: now,
          };
          db.lots.push(lot);

          const bal = {
            id: uuidv4(),
            materialId: fgMaterialId,
            warehouseId: wo.warehouseId,
            binId: input.binId ?? null,
            lotId: lot.id,
            quantityOnHand: input.outputQty,
            quantityReserved: 0,
            unitCost: mat.standardCost,
            updatedAt: now,
          };
          db.balances.push(bal);

          db.ledger.unshift({
            id: uuidv4(),
            organizationId,
            materialId: fgMaterialId,
            warehouseId: wo.warehouseId,
            binId: input.binId ?? null,
            lotId: lot.id,
            movementType: 'PRODUCTION_OUTPUT',
            quantity: input.outputQty,
            uomId: mat.uomId,
            unitCost: mat.standardCost,
            referenceType: 'PRODUCTION_BATCH',
            referenceId: batch.id,
            reason: `Finished goods output from ${wo.workOrderNumber} (${batch.batchNumber})`,
            performedById: actorId,
            occurredAt: now,
          });

          db.productionOutputs.unshift({
            id: uuidv4(),
            productionBatchId: batch.id,
            materialId: fgMaterialId,
            warehouseId: wo.warehouseId,
            binId: input.binId ?? null,
            lotId: lot.id,
            quantity: input.outputQty,
            recordedById: actorId,
            recordedAt: now,
          });
        }

        if (fgMaterialId && input.scrapQty > 0) {
          db.productionScraps.unshift({
            id: uuidv4(),
            productionBatchId: batch.id,
            materialId: fgMaterialId,
            quantity: input.scrapQty,
            reason: 'Work order completion scrap recorded',
            recordedById: actorId,
            recordedAt: now,
          });
        }

        recordAudit(db, {
          organizationId,
          actorId,
          action: 'WORK_ORDER_COMPLETED',
          entityType: 'WorkOrder',
          entityId: wo.id,
          requestId,
          afterData: { outputQty: input.outputQty, scrapQty: input.scrapQty, batchNumber: batch.batchNumber },
        });
        return { workOrder: wo, batch };
      },
    );
  },

  async cancelWorkOrder(organizationId: string, actorId: string, workOrderId: string, requestId?: string) {
    return dbStore.withTransaction([`wo:${workOrderId}`], (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
      if (!wo) throw notFound('Work Order');
      if (!VALID_TRANSITIONS[wo.status].includes('CANCELLED')) {
        throw conflict(`Cannot cancel Work Order in status ${wo.status}`, 'INVALID_STATE_TRANSITION');
      }

      const now = new Date().toISOString();
      // Release unissued material reservations
      for (const res of db.reservations.filter((r) => r.workOrderId === wo.id && r.status === 'RESERVED')) {
        const unissued = subQty(res.reservedQty, res.issuedQty);
        let toRelease = unissued;
        for (const bal of db.balances.filter((b) => b.materialId === res.materialId && b.warehouseId === res.warehouseId)) {
          if (toRelease <= 0) break;
          const dec = Math.min(bal.quantityReserved, toRelease);
          bal.quantityReserved = subQty(bal.quantityReserved, dec);
          bal.updatedAt = now;
          toRelease = subQty(toRelease, dec);
        }
        res.status = 'RELEASED';
        res.updatedAt = now;
      }

      wo.status = 'CANCELLED';
      wo.updatedAt = now;
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'WORK_ORDER_CANCELLED',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
      });
      return wo;
    });
  },

  async returnMaterials(
    organizationId: string,
    actorId: string,
    workOrderId: string,
    input: { materialId: string; warehouseId: string; quantity: number; reason: string },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`wo:${workOrderId}`, `bal:${input.materialId}:${input.warehouseId}`], (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
      if (!wo) throw notFound('Work Order');
      const cons = db.consumptions.find(
        (c) => c.workOrderId === wo.id && c.materialId === input.materialId && c.warehouseId === input.warehouseId,
      );
      if (!cons) throw badRequest('No issued material consumption found to return');

      const returnable = subQty(cons.issuedQty, cons.returnedQty);
      if (input.quantity > returnable) {
        throw badRequest(`Cannot return ${input.quantity}; maximum returnable quantity is ${returnable}`);
      }

      const now = new Date().toISOString();
      cons.returnedQty = addQty(cons.returnedQty, input.quantity);
      cons.consumedQty = subQty(cons.issuedQty, cons.returnedQty);

      const mat = db.materials.find((m) => m.id === input.materialId)!;
      let bal = db.balances.find((b) => b.materialId === input.materialId && b.warehouseId === input.warehouseId);
      if (!bal) {
        bal = {
          id: uuidv4(),
          materialId: input.materialId,
          warehouseId: input.warehouseId,
          binId: null,
          lotId: cons.lotId ?? null,
          quantityOnHand: 0,
          quantityReserved: 0,
          unitCost: mat.standardCost,
          updatedAt: now,
        };
        db.balances.push(bal);
      }
      bal.quantityOnHand = addQty(bal.quantityOnHand, input.quantity);
      bal.updatedAt = now;

      const ledgerEntry = {
        id: uuidv4(),
        organizationId,
        materialId: input.materialId,
        warehouseId: input.warehouseId,
        binId: bal.binId ?? null,
        lotId: bal.lotId ?? null,
        movementType: 'RETURN' as const,
        quantity: input.quantity,
        uomId: mat.uomId,
        unitCost: bal.unitCost,
        referenceType: 'WORK_ORDER',
        referenceId: wo.id,
        reason: input.reason,
        performedById: actorId,
        occurredAt: now,
      };
      db.ledger.unshift(ledgerEntry);

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'MATERIAL_RETURNED_FROM_WORK_ORDER',
        entityType: 'WorkOrder',
        entityId: wo.id,
        requestId,
        afterData: { materialId: input.materialId, quantity: input.quantity },
      });
      return { consumption: cons, ledgerEntry };
    });
  },

  listOperations(workOrderId: string) {
    return dbStore.data.workOrderOperations
      .filter((op) => op.workOrderId === workOrderId)
      .sort((a, b) => a.sequence - b.sequence);
  },

  async addOperation(
    organizationId: string,
    actorId: string,
    workOrderId: string,
    input: { sequence: number; operationName: string; workCenter: string; plannedMinutes: number },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`wo:${workOrderId}`], (db) => {
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.organizationId === organizationId);
      if (!wo) throw notFound('Work Order');
      const op = {
        id: uuidv4(),
        workOrderId,
        sequence: input.sequence,
        operationName: input.operationName,
        workCenter: input.workCenter,
        plannedMinutes: input.plannedMinutes,
        actualMinutes: null,
        status: 'PENDING' as const,
      };
      db.workOrderOperations.push(op);
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'WORK_ORDER_OPERATION_ADDED',
        entityType: 'WorkOrder',
        entityId: workOrderId,
        requestId,
      });
      return op;
    });
  },
};
