import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../../database/store.js';
import type { SupplierRecord, SupplierStatus } from '../../database/types.js';
import { conflict, notFound } from '../../utils/errors.js';
import { recordAudit } from '../audit/audit.service.js';

export const suppliersService = {
  list(organizationId: string, filters: { search?: string; status?: string; supplierIdScope?: string | null }) {
    let items = dbStore.data.suppliers.filter((s) => s.organizationId === organizationId);
    if (filters.supplierIdScope) {
      items = items.filter((s) => s.id === filters.supplierIdScope);
    }
    if (filters.status) {
      items = items.filter((s) => s.status === filters.status);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q) || s.category.toLowerCase().includes(q),
      );
    }
    return items;
  },

  getById(organizationId: string, id: string): SupplierRecord {
    const sup = dbStore.data.suppliers.find((s) => s.id === id && s.organizationId === organizationId);
    if (!sup) throw notFound('Supplier');
    return sup;
  },

  async create(
    organizationId: string,
    actorId: string,
    input: {
      code: string;
      name: string;
      category: string;
      taxId?: string;
      paymentTerms?: string;
      leadTimeDays?: number;
      contacts?: Array<{ name: string; email: string; phone?: string; role?: string; isPrimary: boolean }>;
      addresses?: Array<{ type: string; line1: string; city: string; country: string; isPrimary: boolean }>;
    },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`suppliers:${organizationId}`], (db) => {
      const dup = db.suppliers.some(
        (s) => s.organizationId === organizationId && s.code.toLowerCase() === input.code.toLowerCase(),
      );
      if (dup) throw conflict(`Supplier code ${input.code} already exists in organization`);

      const now = new Date().toISOString();
      const supplier: SupplierRecord = {
        id: uuidv4(),
        organizationId,
        code: input.code.toUpperCase(),
        name: input.name,
        category: input.category,
        status: 'PENDING',
        taxId: input.taxId ?? null,
        paymentTerms: input.paymentTerms ?? 'NET_30',
        leadTimeDays: input.leadTimeDays ?? 7,
        rating: 5.0,
        contacts: (input.contacts ?? []).map((c) => ({ id: uuidv4(), ...c })),
        addresses: (input.addresses ?? []).map((a) => ({ id: uuidv4(), ...a })),
        documents: [],
        createdAt: now,
        updatedAt: now,
      };
      db.suppliers.push(supplier);
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'SUPPLIER_CREATED',
        entityType: 'Supplier',
        entityId: supplier.id,
        requestId,
        afterData: { code: supplier.code, name: supplier.name, status: supplier.status },
      });
      return supplier;
    });
  },

  async update(
    organizationId: string,
    actorId: string,
    id: string,
    patch: { name?: string; category?: string; paymentTerms?: string; leadTimeDays?: number; status?: SupplierStatus },
    requestId?: string,
  ) {
    return dbStore.withTransaction([`supplier:${id}`], (db) => {
      const sup = db.suppliers.find((s) => s.id === id && s.organizationId === organizationId);
      if (!sup) throw notFound('Supplier');

      const before = { name: sup.name, status: sup.status, paymentTerms: sup.paymentTerms };
      if (patch.name !== undefined) sup.name = patch.name;
      if (patch.category !== undefined) sup.category = patch.category;
      if (patch.paymentTerms !== undefined) sup.paymentTerms = patch.paymentTerms;
      if (patch.leadTimeDays !== undefined) sup.leadTimeDays = patch.leadTimeDays;
      if (patch.status !== undefined) sup.status = patch.status;
      sup.updatedAt = new Date().toISOString();

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'SUPPLIER_UPDATED',
        entityType: 'Supplier',
        entityId: sup.id,
        requestId,
        beforeData: before,
        afterData: { name: sup.name, status: sup.status, paymentTerms: sup.paymentTerms },
      });
      return sup;
    });
  },

  async approve(organizationId: string, actorId: string, id: string, requestId?: string) {
    return dbStore.withTransaction([`supplier:${id}`], (db) => {
      const sup = db.suppliers.find((s) => s.id === id && s.organizationId === organizationId);
      if (!sup) throw notFound('Supplier');
      const prev = sup.status;
      sup.status = 'ACTIVE';
      sup.updatedAt = new Date().toISOString();
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'SUPPLIER_APPROVED',
        entityType: 'Supplier',
        entityId: sup.id,
        requestId,
        beforeData: { status: prev },
        afterData: { status: sup.status },
      });
      return sup;
    });
  },
};
