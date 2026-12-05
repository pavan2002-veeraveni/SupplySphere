import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../../database/store.js';
import type { PurchaseOrderRecord, PurchaseOrderStatus } from '../../database/types.js';
import { addMoney, calcLineTotal } from '../../utils/decimal.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { recordAudit } from '../audit/audit.service.js';

export const purchaseOrdersService = {
  list(organizationId: string, filters: { status?: string; supplierIdScope?: string | null }) {
    let orders = dbStore.data.purchaseOrders.filter((p) => p.organizationId === organizationId);
    if (filters.supplierIdScope) {
      orders = orders.filter((p) => p.supplierId === filters.supplierIdScope);
    }
    if (filters.status) {
      orders = orders.filter((p) => p.status === filters.status);
    }
    return orders;
  },

  getById(organizationId: string, id: string): PurchaseOrderRecord {
    const po = dbStore.data.purchaseOrders.find((p) => p.id === id && p.organizationId === organizationId);
    if (!po) throw notFound('Purchase Order');
    return po;
  },

  async create(
    organizationId: string,
    actorId: string,
    input: {
      plantId: string;
      supplierId: string;
      currency?: string;
      expectedDate?: string;
      notes?: string;
      items: Array<{ materialId: string; uomId: string; orderedQty: number; unitPrice: number }>;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`po:org:${organizationId}`], (db) => {
      const supplier = db.suppliers.find((s) => s.id === input.supplierId && s.organizationId === organizationId);
      if (!supplier) throw notFound('Supplier');
      if (supplier.status !== 'ACTIVE') {
        throw badRequest(
          `Cannot create purchase order for ${supplier.status} supplier (${supplier.code}). Supplier must be ACTIVE.`,
          [],
          'INVALID_STATE_TRANSITION',
        );
      }

      const plant = db.plants.find((p) => p.id === input.plantId && p.organizationId === organizationId);
      if (!plant) throw notFound('Plant');

      const poId = uuidv4();
      let totalAmount = 0;
      const items = input.items.map((item) => {
        const mat = db.materials.find((m) => m.id === item.materialId && m.organizationId === organizationId);
        if (!mat) throw notFound(`Material ${item.materialId}`);
        const lineTotal = calcLineTotal(item.orderedQty, item.unitPrice);
        totalAmount = addMoney(totalAmount, lineTotal);
        return {
          id: uuidv4(),
          purchaseOrderId: poId,
          materialId: item.materialId,
          uomId: item.uomId,
          orderedQty: item.orderedQty,
          receivedQty: 0,
          rejectedQty: 0,
          unitPrice: item.unitPrice,
          lineTotal,
        };
      });

      const now = new Date().toISOString();
      const poNumber = `PO-${new Date().getFullYear()}-${String(db.purchaseOrders.length + 1001)}`;
      const po: PurchaseOrderRecord = {
        id: poId,
        organizationId,
        plantId: input.plantId,
        supplierId: input.supplierId,
        poNumber,
        status: 'DRAFT',
        currency: input.currency ?? 'USD',
        totalAmount,
        expectedDate: input.expectedDate ?? null,
        notes: input.notes ?? null,
        createdById: actorId,
        items,
        statusHistory: [
          { id: uuidv4(), fromStatus: null, toStatus: 'DRAFT', changedById: actorId, changedAt: now },
        ],
        approvals: [],
        createdAt: now,
        updatedAt: now,
      };
      db.purchaseOrders.unshift(po);

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'PURCHASE_ORDER_CREATED',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        requestId,
        afterData: { poNumber: po.poNumber, supplierId: po.supplierId, totalAmount: po.totalAmount },
      });
      return po;
    });
  },

  async update(
    organizationId: string,
    actorId: string,
    id: string,
    patch: {
      expectedDate?: string;
      notes?: string;
      items?: Array<{ materialId: string; uomId: string; orderedQty: number; unitPrice: number }>;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`po:${id}`], (db) => {
      const po = db.purchaseOrders.find((p) => p.id === id && p.organizationId === organizationId);
      if (!po) throw notFound('Purchase Order');

      if (!['DRAFT', 'PENDING_APPROVAL'].includes(po.status)) {
        throw conflict(
          `Purchase order in status ${po.status} cannot be modified directly after approval`,
          'INVALID_STATE_TRANSITION',
        );
      }

      if (patch.expectedDate !== undefined) po.expectedDate = patch.expectedDate;
      if (patch.notes !== undefined) po.notes = patch.notes;
      if (patch.items) {
        let totalAmount = 0;
        po.items = patch.items.map((item) => {
          const lineTotal = calcLineTotal(item.orderedQty, item.unitPrice);
          totalAmount = addMoney(totalAmount, lineTotal);
          return {
            id: uuidv4(),
            purchaseOrderId: po.id,
            materialId: item.materialId,
            uomId: item.uomId,
            orderedQty: item.orderedQty,
            receivedQty: 0,
            rejectedQty: 0,
            unitPrice: item.unitPrice,
            lineTotal,
          };
        });
        po.totalAmount = totalAmount;
      }
      po.updatedAt = new Date().toISOString();

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'PURCHASE_ORDER_UPDATED',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        requestId,
        afterData: { totalAmount: po.totalAmount, status: po.status },
      });
      return po;
    });
  },

  async submit(organizationId: string, actorId: string, id: string, requestId?: string) {
    return dbStore.withTransaction([`po:${id}`], (db) => {
      const po = db.purchaseOrders.find((p) => p.id === id && p.organizationId === organizationId);
      if (!po) throw notFound('Purchase Order');
      if (po.status !== 'DRAFT') {
        throw conflict(`Only DRAFT purchase orders can be submitted (current: ${po.status})`, 'INVALID_STATE_TRANSITION');
      }
      const prev = po.status;
      po.status = 'PENDING_APPROVAL';
      po.updatedAt = new Date().toISOString();
      po.statusHistory.push({
        id: uuidv4(),
        fromStatus: prev,
        toStatus: 'PENDING_APPROVAL',
        changedById: actorId,
        changedAt: po.updatedAt,
      });
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'PURCHASE_ORDER_SUBMITTED',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        requestId,
      });
      return po;
    });
  },

  async approve(
    organizationId: string,
    actorId: string,
    actorApprovalLimit: number,
    isAdmin: boolean,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
    requestId?: string,
  ) {
    return dbStore.withTransaction([`po:${id}`], (db) => {
      const po = db.purchaseOrders.find((p) => p.id === id && p.organizationId === organizationId);
      if (!po) throw notFound('Purchase Order');
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(po.status)) {
        throw conflict(`Purchase Order ${po.poNumber} cannot be approved from ${po.status}`, 'INVALID_STATE_TRANSITION');
      }

      if (decision === 'APPROVED' && !isAdmin && po.totalAmount > actorApprovalLimit) {
        throw forbidden(
          `PO total $${po.totalAmount} exceeds approver limit of $${actorApprovalLimit}`,
          'APPROVAL_LIMIT_EXCEEDED',
        );
      }

      const now = new Date().toISOString();
      const prevStatus: PurchaseOrderStatus = po.status;
      const nextStatus: PurchaseOrderStatus = decision === 'APPROVED' ? 'APPROVED' : 'CANCELLED';
      po.status = nextStatus;
      if (decision === 'APPROVED') {
        po.approvedById = actorId;
        po.approvedAt = now;
      }
      po.updatedAt = now;
      po.approvals.push({
        id: uuidv4(),
        approverId: actorId,
        decision,
        comments: comments ?? null,
        amountAtDecision: po.totalAmount,
        decidedAt: now,
      });
      po.statusHistory.push({
        id: uuidv4(),
        fromStatus: prevStatus,
        toStatus: nextStatus,
        changedById: actorId,
        reason: comments ?? null,
        changedAt: now,
      });

      recordAudit(db, {
        organizationId,
        actorId,
        action: decision === 'APPROVED' ? 'PURCHASE_ORDER_APPROVED' : 'PURCHASE_ORDER_REJECTED',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        requestId,
        afterData: { status: po.status, totalAmount: po.totalAmount },
      });
      return po;
    });
  },

  async sendToSupplier(organizationId: string, actorId: string, id: string, requestId?: string) {
    return dbStore.withTransaction([`po:${id}`], (db) => {
      const po = db.purchaseOrders.find((p) => p.id === id && p.organizationId === organizationId);
      if (!po) throw notFound('Purchase Order');
      if (po.status !== 'APPROVED') {
        throw conflict(`Only APPROVED purchase orders can be sent (current: ${po.status})`, 'INVALID_STATE_TRANSITION');
      }
      const now = new Date().toISOString();
      po.status = 'SENT';
      po.updatedAt = now;
      po.statusHistory.push({
        id: uuidv4(),
        fromStatus: 'APPROVED',
        toStatus: 'SENT',
        changedById: actorId,
        changedAt: now,
      });
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'PURCHASE_ORDER_SENT',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        requestId,
      });
      return po;
    });
  },

  listRequisitions(organizationId: string) {
    return dbStore.data.requisitions.filter((r) => r.organizationId === organizationId);
  },

  async createRequisition(
    organizationId: string,
    actorId: string,
    input: {
      plantId: string;
      neededByDate?: string;
      notes?: string;
      items: Array<{ materialId: string; quantity: number; estimatedUnitPrice: number }>;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`req:${organizationId}`], (db) => {
      const now = new Date().toISOString();
      const reqRecord = {
        id: uuidv4(),
        organizationId,
        plantId: input.plantId,
        requisitionNumber: `PR-${new Date().getFullYear()}-${String(db.requisitions.length + 101)}`,
        requestedById: actorId,
        status: 'SUBMITTED' as const,
        neededByDate: input.neededByDate ?? null,
        notes: input.notes ?? null,
        items: input.items,
        createdAt: now,
        updatedAt: now,
      };
      db.requisitions.unshift(reqRecord);
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'REQUISITION_CREATED',
        entityType: 'PurchaseRequisition',
        entityId: reqRecord.id,
        requestId,
      });
      return reqRecord;
    });
  },
};
