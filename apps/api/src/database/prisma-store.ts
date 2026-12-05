import type { Prisma, PrismaClient } from '@prisma/client';
import { lockInventoryRowsForUpdate } from './pg-transaction.js';
import { ROLE_PERMISSIONS, type SeedDataset } from './seed-data.js';
import type { RoleName } from './types.js';

type DbClient = PrismaClient | Prisma.TransactionClient;

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

export async function hydrateFromPostgres(client: DbClient): Promise<SeedDataset> {
  const [
    orgs,
    plants,
    uoms,
    unitConversions,
    categories,
    users,
    refreshTokens,
    suppliers,
    warehouses,
    materials,
    products,
    bomHeaders,
    requisitions,
    purchaseOrders,
    goodsReceipts,
    supplierInvoices,
    lots,
    balances,
    ledger,
    transfers,
    workOrders,
    reservations,
    consumptions,
    batches,
    inspections,
    qualityHolds,
    dispatchOrders,
    downtimes,
    integrationConfigs,
    integrationLogs,
    webhookEvents,
    idempotencyRecords,
    auditLogs,
    stockAdjustments,
    productVariants,
    workOrderOperations,
    productionOutputs,
    productionScraps,
    qualityPlans,
    importJobs,
    exportJobs,
    backgroundJobLogs,
  ] = await Promise.all([
    client.organization.findMany(),
    client.plant.findMany(),
    client.unitOfMeasure.findMany(),
    client.unitConversion.findMany(),
    client.materialCategory.findMany(),
    client.user.findMany({
      include: {
        userRoles: { include: { role: true } },
        plantAccess: true,
        warehouseAccess: true,
      },
    }),
    client.refreshToken.findMany(),
    client.supplier.findMany({
      include: { contacts: true, addresses: true, documents: true },
    }),
    client.warehouse.findMany({ include: { bins: true } }),
    client.material.findMany(),
    client.product.findMany(),
    client.bomHeader.findMany({
      include: { versions: { include: { components: true }, orderBy: { versionNumber: 'asc' } } },
    }),
    client.purchaseRequisition.findMany({ orderBy: { createdAt: 'desc' } }),
    client.purchaseOrder.findMany({
      include: { items: true, statusHistory: true, approvals: true },
      orderBy: { createdAt: 'desc' },
    }),
    client.goodsReceipt.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }),
    client.supplierInvoice.findMany(),
    client.inventoryLot.findMany(),
    client.inventoryBalance.findMany(),
    client.inventoryLedger.findMany({ orderBy: { occurredAt: 'desc' } }),
    client.stockTransfer.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }),
    client.workOrder.findMany({ orderBy: { createdAt: 'desc' } }),
    client.materialReservation.findMany(),
    client.materialConsumption.findMany(),
    client.productionBatch.findMany({ orderBy: { createdAt: 'desc' } }),
    client.qualityInspection.findMany({
      include: { items: true, defects: true },
      orderBy: { createdAt: 'desc' },
    }),
    client.qualityHold.findMany({ include: { releases: true }, orderBy: { placedAt: 'desc' } }),
    client.dispatchOrder.findMany({
      include: {
        items: true,
        shipments: { include: { trackingEvents: true } },
        deliveryConfirmations: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    client.productionDowntime.findMany({ orderBy: { startedAt: 'desc' } }),
    client.integrationConfig.findMany(),
    client.integrationLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    client.webhookEvent.findMany({ orderBy: { createdAt: 'desc' } }),
    client.idempotencyRecord.findMany(),
    client.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    client.stockAdjustment.findMany({ orderBy: { createdAt: 'desc' } }),
    client.productVariant.findMany(),
    client.workOrderOperation.findMany({ orderBy: { sequence: 'asc' } }),
    client.productionOutput.findMany({ orderBy: { recordedAt: 'desc' } }),
    client.productionScrap.findMany({ orderBy: { recordedAt: 'desc' } }),
    client.qualityPlan.findMany(),
    client.importJob.findMany({ orderBy: { createdAt: 'desc' } }),
    client.exportJob.findMany({ orderBy: { createdAt: 'desc' } }),
    client.backgroundJobLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
  ]);

  const org = orgs[0] ?? { id: 'org-apex-mfg', code: 'APEX-MFG', name: 'Apex Industrial Manufacturing Corp' };

  return {
    organization: { id: org.id, code: org.code, name: org.name },
    plants: plants.map((p) => ({
      id: p.id,
      organizationId: p.organizationId,
      code: p.code,
      name: p.name,
      location: p.location,
    })),
    uoms: uoms.map((u) => ({ id: u.id, code: u.code, name: u.name, symbol: u.symbol })),
    unitConversions: unitConversions.map((c) => ({
      id: c.id,
      fromUomId: c.fromUomId,
      toUomId: c.toUomId,
      factor: num(c.factor),
    })),
    categories: categories.map((c) => ({ id: c.id, organizationId: c.organizationId, code: c.code, name: c.name })),
    users: users.map((u) => {
      const roles = u.userRoles.map((ur) => ur.role.name as RoleName);
      const permissions = Array.from(new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? [])));
      return {
        id: u.id,
        organizationId: u.organizationId,
        departmentId: u.departmentId,
        supplierId: u.supplierId,
        email: u.email,
        passwordHash: u.passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        approvalLimit: num(u.approvalLimit),
        isActive: u.isActive,
        tokenVersion: u.tokenVersion,
        roles,
        permissions,
        plantIds: u.plantAccess.map((pa) => pa.plantId),
        warehouseIds: u.warehouseAccess.map((wa) => wa.warehouseId),
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    }),
    refreshTokens: refreshTokens.map((rt) => ({
      id: rt.id,
      userId: rt.userId,
      tokenHash: rt.tokenHash,
      familyId: rt.familyId,
      expiresAt: rt.expiresAt.toISOString(),
      revokedAt: rt.revokedAt?.toISOString() ?? null,
      replacedById: rt.replacedById,
      createdAt: rt.createdAt.toISOString(),
    })),
    suppliers: suppliers.map((s) => ({
      id: s.id,
      organizationId: s.organizationId,
      code: s.code,
      name: s.name,
      category: s.category,
      status: s.status,
      taxId: s.taxId,
      paymentTerms: s.paymentTerms,
      leadTimeDays: s.leadTimeDays,
      rating: num(s.rating),
      contacts: s.contacts.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone ?? undefined,
        role: c.role ?? undefined,
        isPrimary: c.isPrimary,
      })),
      addresses: s.addresses.map((a) => ({
        id: a.id,
        type: a.type,
        line1: a.line1,
        city: a.city,
        country: a.country,
        isPrimary: a.isPrimary,
      })),
      documents: s.documents.map((d) => ({
        id: d.id,
        docType: d.docType,
        title: d.title,
        fileUrl: d.fileUrl,
        expiresAt: d.expiresAt?.toISOString() ?? null,
      })),
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    })),
    warehouses: warehouses.map((w) => ({
      id: w.id,
      organizationId: w.organizationId,
      plantId: w.plantId,
      code: w.code,
      name: w.name,
      isActive: w.isActive,
      bins: w.bins.map((b) => ({
        id: b.id,
        warehouseId: b.warehouseId,
        code: b.code,
        zone: b.zone,
        isActive: b.isActive,
      })),
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    })),
    materials: materials.map((m) => ({
      id: m.id,
      organizationId: m.organizationId,
      categoryId: m.categoryId,
      uomId: m.uomId,
      sku: m.sku,
      name: m.name,
      description: m.description,
      type: m.type,
      standardCost: num(m.standardCost),
      reorderPoint: num(m.reorderPoint),
      safetyStock: num(m.safetyStock),
      leadTimeDays: m.leadTimeDays,
      isActive: m.isActive,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    })),
    products: products.map((p) => ({
      id: p.id,
      organizationId: p.organizationId,
      sku: p.sku,
      name: p.name,
      description: p.description,
      uomId: p.uomId,
      materialId: p.materialId,
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
    bomHeaders: bomHeaders.map((b) => ({
      id: b.id,
      organizationId: b.organizationId,
      productId: b.productId,
      code: b.code,
      name: b.name,
      versions: b.versions.map((v) => ({
        id: v.id,
        bomHeaderId: v.bomHeaderId,
        versionNumber: v.versionNumber,
        status: v.status,
        effectiveFrom: v.effectiveFrom?.toISOString() ?? null,
        effectiveTo: v.effectiveTo?.toISOString() ?? null,
        isActive: v.isActive,
        approvedById: v.approvedById,
        approvedAt: v.approvedAt?.toISOString() ?? null,
        components: v.components.map((c) => ({
          id: c.id,
          materialId: c.materialId,
          uomId: c.uomId,
          quantityPerUnit: num(c.quantityPerUnit),
          scrapFactor: num(c.scrapFactor),
          isOptional: c.isOptional,
        })),
        createdAt: v.createdAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
      })),
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    })),
    requisitions: requisitions.map((r) => ({
      id: r.id,
      organizationId: r.organizationId,
      plantId: r.plantId,
      requisitionNumber: r.requisitionNumber,
      requestedById: r.requestedById,
      status: r.status,
      neededByDate: r.neededByDate?.toISOString() ?? null,
      notes: r.notes,
      items: (r.itemsJson as Array<{ materialId: string; quantity: number; estimatedUnitPrice: number }>) ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
    purchaseOrders: purchaseOrders.map((po) => ({
      id: po.id,
      organizationId: po.organizationId,
      plantId: po.plantId,
      supplierId: po.supplierId,
      poNumber: po.poNumber,
      status: po.status,
      currency: po.currency,
      totalAmount: num(po.totalAmount),
      expectedDate: po.expectedDate?.toISOString() ?? null,
      notes: po.notes,
      createdById: po.createdById,
      approvedById: po.approvedById,
      approvedAt: po.approvedAt?.toISOString() ?? null,
      items: po.items.map((i) => ({
        id: i.id,
        purchaseOrderId: i.purchaseOrderId,
        materialId: i.materialId,
        uomId: i.uomId,
        orderedQty: num(i.orderedQty),
        receivedQty: num(i.receivedQty),
        rejectedQty: num(i.rejectedQty),
        unitPrice: num(i.unitPrice),
        lineTotal: num(i.lineTotal),
      })),
      statusHistory: po.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        changedById: h.changedById,
        reason: h.reason,
        changedAt: h.changedAt.toISOString(),
      })),
      approvals: po.approvals.map((a) => ({
        id: a.id,
        approverId: a.approverId,
        decision: a.decision,
        comments: a.comments,
        amountAtDecision: num(a.amountAtDecision),
        decidedAt: a.decidedAt.toISOString(),
      })),
      createdAt: po.createdAt.toISOString(),
      updatedAt: po.updatedAt.toISOString(),
    })),
    goodsReceipts: goodsReceipts.map((g) => ({
      id: g.id,
      organizationId: g.organizationId,
      purchaseOrderId: g.purchaseOrderId,
      warehouseId: g.warehouseId,
      receiptNumber: g.receiptNumber,
      status: g.status,
      receivedById: g.receivedById,
      postedAt: g.postedAt?.toISOString() ?? null,
      idempotencyKey: g.idempotencyKey,
      notes: g.notes,
      items: g.items.map((i) => ({
        id: i.id,
        goodsReceiptId: i.goodsReceiptId,
        poItemId: i.poItemId,
        materialId: i.materialId,
        binId: i.binId,
        lotNumber: i.lotNumber,
        receivedQty: num(i.receivedQty),
        acceptedQty: num(i.acceptedQty),
        rejectedQty: num(i.rejectedQty),
        rejectionReason: i.rejectionReason,
      })),
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    })),
    supplierInvoices: supplierInvoices.map((inv) => ({
      id: inv.id,
      organizationId: inv.organizationId,
      supplierId: inv.supplierId,
      purchaseOrderId: inv.purchaseOrderId,
      invoiceNumber: inv.invoiceNumber,
      amount: num(inv.amount),
      currency: inv.currency,
      status: inv.status,
      issuedAt: inv.issuedAt.toISOString(),
      dueAt: inv.dueAt.toISOString(),
      paidAt: inv.paidAt?.toISOString() ?? null,
    })),
    lots: lots.map((l) => ({
      id: l.id,
      materialId: l.materialId,
      lotNumber: l.lotNumber,
      supplierId: l.supplierId,
      goodsReceiptItemId: l.goodsReceiptItemId,
      productionBatchId: l.productionBatchId,
      manufacturedAt: l.manufacturedAt?.toISOString() ?? null,
      expiresAt: l.expiresAt?.toISOString() ?? null,
      status: l.status,
      createdAt: l.createdAt.toISOString(),
    })),
    balances: balances.map((b) => ({
      id: b.id,
      materialId: b.materialId,
      warehouseId: b.warehouseId,
      binId: b.binId,
      lotId: b.lotId,
      quantityOnHand: num(b.quantityOnHand),
      quantityReserved: num(b.quantityReserved),
      unitCost: num(b.unitCost),
      updatedAt: b.updatedAt.toISOString(),
    })),
    ledger: ledger.map((l) => ({
      id: l.id,
      organizationId: l.organizationId,
      materialId: l.materialId,
      warehouseId: l.warehouseId,
      binId: l.binId,
      lotId: l.lotId,
      movementType: l.movementType,
      quantity: num(l.quantity),
      uomId: l.uomId,
      unitCost: num(l.unitCost),
      referenceType: l.referenceType,
      referenceId: l.referenceId,
      reason: l.reason,
      idempotencyKey: l.idempotencyKey,
      performedById: l.performedById,
      occurredAt: l.occurredAt.toISOString(),
    })),
    transfers: transfers.map((t) => ({
      id: t.id,
      organizationId: t.organizationId,
      fromWarehouseId: t.fromWarehouseId,
      toWarehouseId: t.toWarehouseId,
      transferNumber: t.transferNumber,
      status: t.status,
      createdById: t.createdById,
      completedAt: t.completedAt?.toISOString() ?? null,
      items: t.items.map((i) => ({
        id: i.id,
        materialId: i.materialId,
        fromBinId: i.fromBinId,
        toBinId: i.toBinId,
        lotId: i.lotId,
        quantity: num(i.quantity),
      })),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    workOrders: workOrders.map((w) => ({
      id: w.id,
      organizationId: w.organizationId,
      plantId: w.plantId,
      warehouseId: w.warehouseId,
      workOrderNumber: w.workOrderNumber,
      productId: w.productId,
      bomVersionId: w.bomVersionId,
      plannedQty: num(w.plannedQty),
      producedQty: num(w.producedQty),
      scrapQty: num(w.scrapQty),
      status: w.status,
      priority: w.priority,
      scheduledStart: w.scheduledStart?.toISOString() ?? null,
      scheduledEnd: w.scheduledEnd?.toISOString() ?? null,
      actualStart: w.actualStart?.toISOString() ?? null,
      actualEnd: w.actualEnd?.toISOString() ?? null,
      createdById: w.createdById,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    })),
    reservations: reservations.map((r) => ({
      id: r.id,
      workOrderId: r.workOrderId,
      materialId: r.materialId,
      warehouseId: r.warehouseId,
      requiredQty: num(r.requiredQty),
      reservedQty: num(r.reservedQty),
      issuedQty: num(r.issuedQty),
      consumedQty: num(r.consumedQty),
      status: r.status,
      idempotencyKey: r.idempotencyKey,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
    consumptions: consumptions.map((c) => ({
      id: c.id,
      workOrderId: c.workOrderId,
      productionBatchId: c.productionBatchId,
      materialReservationId: c.materialReservationId,
      materialId: c.materialId,
      warehouseId: c.warehouseId,
      lotId: c.lotId,
      issuedQty: num(c.issuedQty),
      consumedQty: num(c.consumedQty),
      returnedQty: num(c.returnedQty),
      performedById: c.performedById,
      consumedAt: c.consumedAt.toISOString(),
    })),
    batches: batches.map((b) => ({
      id: b.id,
      organizationId: b.organizationId,
      workOrderId: b.workOrderId,
      batchNumber: b.batchNumber,
      status: b.status,
      outputQty: num(b.outputQty),
      scrapQty: num(b.scrapQty),
      startedAt: b.startedAt.toISOString(),
      completedAt: b.completedAt?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    })),
    inspections: inspections.map((i) => ({
      id: i.id,
      organizationId: i.organizationId,
      inspectionNumber: i.inspectionNumber,
      inspectionType: i.inspectionType,
      qualityPlanId: i.qualityPlanId,
      goodsReceiptId: i.goodsReceiptId,
      productionBatchId: i.productionBatchId,
      lotId: i.lotId,
      status: i.status,
      inspectorId: i.inspectorId,
      inspectedAt: i.inspectedAt?.toISOString() ?? null,
      notes: i.notes,
      items: i.items.map((it) => ({
        id: it.id,
        parameterName: it.parameterName,
        expectedSpec: it.expectedSpec,
        measuredValue: it.measuredValue,
        passed: it.passed,
      })),
      defects: i.defects.map((d) => ({
        id: d.id,
        defectCode: d.defectCode,
        severity: d.severity,
        quantity: num(d.quantity),
        description: d.description,
      })),
      createdAt: i.createdAt.toISOString(),
      updatedAt: i.updatedAt.toISOString(),
    })),
    qualityHolds: qualityHolds.map((h) => ({
      id: h.id,
      organizationId: h.organizationId,
      inspectionId: h.inspectionId,
      productionBatchId: h.productionBatchId,
      lotId: h.lotId,
      reason: h.reason,
      status: h.status,
      placedById: h.placedById,
      placedAt: h.placedAt.toISOString(),
      releases: h.releases.map((r) => ({
        id: r.id,
        releasedById: r.releasedById,
        decision: r.decision,
        notes: r.notes,
        releasedAt: r.releasedAt.toISOString(),
      })),
    })),
    dispatchOrders: dispatchOrders.map((d) => {
      const shp = d.shipments[0] ?? null;
      const dc = d.deliveryConfirmations[0] ?? null;
      return {
        id: d.id,
        organizationId: d.organizationId,
        warehouseId: d.warehouseId,
        dispatchNumber: d.dispatchNumber,
        customerName: d.customerName,
        destinationAddress: d.destinationAddress,
        status: d.status,
        createdById: d.createdById,
        dispatchedAt: d.dispatchedAt?.toISOString() ?? null,
        items: d.items.map((i) => ({
          id: i.id,
          productId: i.productId,
          materialId: i.materialId,
          productionBatchId: i.productionBatchId,
          lotId: i.lotId,
          quantity: num(i.quantity),
        })),
        shipment: shp
          ? {
              id: shp.id,
              carrierName: shp.carrierName,
              trackingNumber: shp.trackingNumber,
              providerType: 'SANDBOX_MOCK' as const,
              status: shp.status,
              shippedAt: shp.shippedAt.toISOString(),
              estimatedDelivery: shp.estimatedDelivery?.toISOString() ?? null,
              trackingEvents: shp.trackingEvents.map((te) => ({
                id: te.id,
                status: te.status,
                location: te.location,
                details: te.details,
                occurredAt: te.occurredAt.toISOString(),
              })),
            }
          : null,
        deliveryConfirmation: dc
          ? {
              id: dc.id,
              receivedBy: dc.receivedBy,
              signedAt: dc.signedAt.toISOString(),
              notes: dc.notes,
            }
          : null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      };
    }),
    downtimes: downtimes.map((dt) => ({
      id: dt.id,
      plantId: dt.plantId,
      workOrderId: dt.workOrderId ?? undefined,
      workCenter: dt.workCenter,
      reasonCode: dt.reasonCode,
      description: dt.description ?? '',
      startedAt: dt.startedAt.toISOString(),
      endedAt: dt.endedAt?.toISOString() ?? dt.startedAt.toISOString(),
      durationMinutes: dt.durationMinutes,
    })),
    integrationConfigs: integrationConfigs.map((c) => ({
      id: c.id,
      organizationId: c.organizationId,
      name: c.name,
      providerType: c.providerType,
      isMock: c.isMock,
      endpointUrl: c.endpointUrl ?? '',
      isActive: c.isActive,
    })),
    integrationLogs: integrationLogs.map((l) => ({
      id: l.id,
      integrationConfigId: l.integrationConfigId,
      direction: l.direction,
      status: l.status,
      requestPayload: l.requestPayload,
      responsePayload: l.responsePayload,
      errorMessage: l.errorMessage,
      durationMs: l.durationMs,
      createdAt: l.createdAt.toISOString(),
    })),
    webhookEvents: webhookEvents.map((w) => ({
      id: w.id,
      organizationId: w.organizationId,
      source: w.source,
      eventType: w.eventType,
      externalEventId: w.externalEventId,
      signatureValid: w.signatureValid,
      payload: w.payload,
      status: w.status,
      retryCount: w.retryCount,
      lastError: w.lastError,
      processedAt: w.processedAt?.toISOString() ?? null,
      createdAt: w.createdAt.toISOString(),
    })),
    idempotencyRecords: idempotencyRecords.map((r) => ({
      key: r.key,
      endpoint: r.endpoint,
      actorId: r.actorId,
      statusCode: r.statusCode,
      responseBody: r.responseBody,
      createdAt: r.createdAt.toISOString(),
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      organizationId: a.organizationId,
      actorId: a.actorId,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      requestId: a.requestId,
      ipAddress: a.ipAddress,
      beforeData: a.beforeData,
      afterData: a.afterData,
      metadata: a.metadata,
      createdAt: a.createdAt.toISOString(),
    })),
    notifications: [],
    stockAdjustments: stockAdjustments.map((sa) => ({
      id: sa.id,
      organizationId: sa.organizationId,
      warehouseId: sa.warehouseId,
      materialId: sa.materialId,
      binId: sa.binId,
      lotId: sa.lotId,
      adjustmentType: sa.adjustmentType,
      quantityDelta: num(sa.quantityDelta),
      reason: sa.reason,
      createdById: sa.createdById,
      approvedById: sa.approvedById,
      createdAt: sa.createdAt.toISOString(),
    })),
    productVariants: productVariants.map((pv) => ({
      id: pv.id,
      productId: pv.productId,
      sku: pv.sku,
      name: pv.name,
      attributes: pv.attributes,
    })),
    workOrderOperations: workOrderOperations.map((op) => ({
      id: op.id,
      workOrderId: op.workOrderId,
      sequence: op.sequence,
      operationName: op.operationName,
      workCenter: op.workCenter,
      plannedMinutes: op.plannedMinutes,
      actualMinutes: op.actualMinutes,
      status: op.status,
    })),
    productionOutputs: productionOutputs.map((po) => ({
      id: po.id,
      productionBatchId: po.productionBatchId,
      materialId: po.materialId,
      warehouseId: po.warehouseId,
      binId: po.binId,
      lotId: po.lotId,
      quantity: num(po.quantity),
      recordedById: po.recordedById,
      recordedAt: po.recordedAt.toISOString(),
    })),
    productionScraps: productionScraps.map((ps) => ({
      id: ps.id,
      productionBatchId: ps.productionBatchId,
      materialId: ps.materialId,
      quantity: num(ps.quantity),
      reason: ps.reason,
      recordedById: ps.recordedById,
      recordedAt: ps.recordedAt.toISOString(),
    })),
    qualityPlans: qualityPlans.map((qp) => ({
      id: qp.id,
      organizationId: qp.organizationId,
      name: qp.name,
      inspectionType: qp.inspectionType,
      productId: qp.productId,
      materialId: qp.materialId,
      criteria: qp.criteria,
      isActive: qp.isActive,
    })),
    importJobs: importJobs.map((ij) => ({
      id: ij.id,
      organizationId: ij.organizationId,
      jobType: ij.jobType,
      fileName: ij.fileName,
      status: ij.status,
      totalRows: ij.totalRows,
      successRows: ij.successRows,
      failedRows: ij.failedRows,
      errorReport: ij.errorReport,
      createdById: ij.createdById,
      createdAt: ij.createdAt.toISOString(),
      updatedAt: ij.updatedAt.toISOString(),
    })),
    exportJobs: exportJobs.map((ej) => ({
      id: ej.id,
      organizationId: ej.organizationId,
      jobType: ej.jobType,
      format: ej.format,
      status: ej.status,
      fileUrl: ej.fileUrl,
      createdById: ej.createdById,
      createdAt: ej.createdAt.toISOString(),
      updatedAt: ej.updatedAt.toISOString(),
    })),
    backgroundJobLogs: backgroundJobLogs.map((bj) => ({
      id: bj.id,
      queueName: bj.queueName,
      jobId: bj.jobId,
      jobName: bj.jobName,
      status: bj.status,
      attempts: bj.attempts,
      payload: bj.payload,
      errorMessage: bj.errorMessage,
      createdAt: bj.createdAt.toISOString(),
      completedAt: bj.completedAt?.toISOString() ?? null,
    })),
  };
}

function diffChanged<T extends { id: string }>(before: T[], after: T[]): T[] {
  const beforeMap = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  return after.filter((item) => beforeMap.get(item.id) !== JSON.stringify(item));
}

function diffCreated<T extends { id: string }>(before: T[], after: T[]): T[] {
  const ids = new Set(before.map((i) => i.id));
  return after.filter((i) => !ids.has(i.id));
}

export async function persistDeltaToPostgres(
  tx: Prisma.TransactionClient,
  before: SeedDataset,
  after: SeedDataset,
): Promise<void> {
  // 1. Users & RefreshTokens
  for (const u of diffChanged(before.users, after.users)) {
    await tx.user.upsert({
      where: { id: u.id },
      update: {
        passwordHash: u.passwordHash,
        approvalLimit: u.approvalLimit,
        isActive: u.isActive,
        tokenVersion: u.tokenVersion,
      },
      create: {
        id: u.id,
        organizationId: u.organizationId,
        supplierId: u.supplierId ?? undefined,
        email: u.email,
        passwordHash: u.passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        approvalLimit: u.approvalLimit,
        isActive: u.isActive,
        tokenVersion: u.tokenVersion,
      },
    });
  }
  for (const rt of diffChanged(before.refreshTokens, after.refreshTokens)) {
    await tx.refreshToken.upsert({
      where: { id: rt.id },
      update: { revokedAt: rt.revokedAt ? new Date(rt.revokedAt) : null, replacedById: rt.replacedById },
      create: {
        id: rt.id,
        userId: rt.userId,
        tokenHash: rt.tokenHash,
        familyId: rt.familyId,
        expiresAt: new Date(rt.expiresAt),
        revokedAt: rt.revokedAt ? new Date(rt.revokedAt) : null,
        replacedById: rt.replacedById,
      },
    });
  }

  // 2. Suppliers
  for (const s of diffChanged(before.suppliers, after.suppliers)) {
    await tx.supplier.upsert({
      where: { id: s.id },
      update: {
        name: s.name,
        category: s.category,
        status: s.status,
        paymentTerms: s.paymentTerms,
        leadTimeDays: s.leadTimeDays,
        rating: s.rating,
      },
      create: {
        id: s.id,
        organizationId: s.organizationId,
        code: s.code,
        name: s.name,
        category: s.category,
        status: s.status,
        taxId: s.taxId ?? undefined,
        paymentTerms: s.paymentTerms,
        leadTimeDays: s.leadTimeDays,
        rating: s.rating,
      },
    });
  }

  // 3. Warehouses & Bins
  for (const w of diffChanged(before.warehouses, after.warehouses)) {
    await tx.warehouse.upsert({
      where: { id: w.id },
      update: { name: w.name, isActive: w.isActive },
      create: {
        id: w.id,
        organizationId: w.organizationId,
        plantId: w.plantId,
        code: w.code,
        name: w.name,
        isActive: w.isActive,
      },
    });
    for (const b of w.bins) {
      await tx.warehouseBin.upsert({
        where: { id: b.id },
        update: { zone: b.zone, isActive: b.isActive },
        create: b,
      });
    }
  }

  // 4. Materials
  for (const m of diffChanged(before.materials, after.materials)) {
    await tx.material.upsert({
      where: { id: m.id },
      update: { name: m.name, standardCost: m.standardCost, reorderPoint: m.reorderPoint, isActive: m.isActive },
      create: {
        id: m.id,
        organizationId: m.organizationId,
        categoryId: m.categoryId,
        uomId: m.uomId,
        sku: m.sku,
        name: m.name,
        description: m.description ?? undefined,
        type: m.type,
        standardCost: m.standardCost,
        reorderPoint: m.reorderPoint,
        safetyStock: m.safetyStock,
        leadTimeDays: m.leadTimeDays,
        isActive: m.isActive,
      },
    });
  }

  // 5. BOM Headers / Versions / Components
  for (const bh of diffChanged(before.bomHeaders, after.bomHeaders)) {
    await tx.bomHeader.upsert({
      where: { id: bh.id },
      update: { name: bh.name },
      create: { id: bh.id, organizationId: bh.organizationId, productId: bh.productId, code: bh.code, name: bh.name },
    });
    for (const ver of bh.versions) {
      await tx.bomVersion.upsert({
        where: { id: ver.id },
        update: {
          status: ver.status,
          isActive: ver.isActive,
          effectiveTo: ver.effectiveTo ? new Date(ver.effectiveTo) : null,
          approvedById: ver.approvedById ?? undefined,
          approvedAt: ver.approvedAt ? new Date(ver.approvedAt) : undefined,
        },
        create: {
          id: ver.id,
          bomHeaderId: ver.bomHeaderId,
          versionNumber: ver.versionNumber,
          status: ver.status,
          effectiveFrom: ver.effectiveFrom ? new Date(ver.effectiveFrom) : undefined,
          effectiveTo: ver.effectiveTo ? new Date(ver.effectiveTo) : undefined,
          isActive: ver.isActive,
          approvedById: ver.approvedById ?? undefined,
          approvedAt: ver.approvedAt ? new Date(ver.approvedAt) : undefined,
        },
      });
      for (const comp of ver.components) {
        await tx.bomComponent.upsert({
          where: { id: comp.id },
          update: { quantityPerUnit: comp.quantityPerUnit, scrapFactor: comp.scrapFactor },
          create: {
            id: comp.id,
            bomVersionId: ver.id,
            materialId: comp.materialId,
            uomId: comp.uomId,
            quantityPerUnit: comp.quantityPerUnit,
            scrapFactor: comp.scrapFactor,
            isOptional: comp.isOptional,
          },
        });
      }
    }
  }

  // 6. Requisitions & Purchase Orders & Supplier Invoices
  for (const req of diffChanged(before.requisitions, after.requisitions)) {
    await tx.purchaseRequisition.upsert({
      where: { id: req.id },
      update: { status: req.status },
      create: {
        id: req.id,
        organizationId: req.organizationId,
        plantId: req.plantId,
        requisitionNumber: req.requisitionNumber,
        requestedById: req.requestedById,
        status: req.status,
        neededByDate: req.neededByDate ? new Date(req.neededByDate) : undefined,
        notes: req.notes ?? undefined,
        itemsJson: req.items,
      },
    });
  }

  for (const po of diffChanged(before.purchaseOrders, after.purchaseOrders)) {
    await tx.purchaseOrder.upsert({
      where: { id: po.id },
      update: {
        status: po.status,
        totalAmount: po.totalAmount,
        expectedDate: po.expectedDate ? new Date(po.expectedDate) : null,
        notes: po.notes ?? null,
        approvedById: po.approvedById ?? null,
        approvedAt: po.approvedAt ? new Date(po.approvedAt) : null,
      },
      create: {
        id: po.id,
        organizationId: po.organizationId,
        plantId: po.plantId,
        supplierId: po.supplierId,
        poNumber: po.poNumber,
        status: po.status,
        currency: po.currency,
        totalAmount: po.totalAmount,
        expectedDate: po.expectedDate ? new Date(po.expectedDate) : undefined,
        notes: po.notes ?? undefined,
        createdById: po.createdById,
        approvedById: po.approvedById ?? undefined,
        approvedAt: po.approvedAt ? new Date(po.approvedAt) : undefined,
      },
    });
    for (const item of po.items) {
      await tx.purchaseOrderItem.upsert({
        where: { id: item.id },
        update: { orderedQty: item.orderedQty, receivedQty: item.receivedQty, rejectedQty: item.rejectedQty, lineTotal: item.lineTotal },
        create: item,
      });
    }
    for (const app of po.approvals) {
      await tx.purchaseApproval.upsert({
        where: { id: app.id },
        update: {},
        create: {
          id: app.id,
          purchaseOrderId: po.id,
          approverId: app.approverId,
          decision: app.decision,
          comments: app.comments ?? undefined,
          amountAtDecision: app.amountAtDecision,
          decidedAt: new Date(app.decidedAt),
        },
      });
    }
    for (const h of po.statusHistory) {
      await tx.purchaseOrderStatusHistory.upsert({
        where: { id: h.id },
        update: {},
        create: {
          id: h.id,
          purchaseOrderId: po.id,
          fromStatus: h.fromStatus ?? undefined,
          toStatus: h.toStatus,
          changedById: h.changedById,
          reason: h.reason ?? undefined,
          changedAt: new Date(h.changedAt),
        },
      });
    }
  }

  for (const inv of diffChanged(before.supplierInvoices, after.supplierInvoices)) {
    await tx.supplierInvoice.upsert({
      where: { id: inv.id },
      update: { status: inv.status, paidAt: inv.paidAt ? new Date(inv.paidAt) : null },
      create: {
        id: inv.id,
        organizationId: inv.organizationId,
        supplierId: inv.supplierId,
        purchaseOrderId: inv.purchaseOrderId,
        invoiceNumber: inv.invoiceNumber,
        amount: inv.amount,
        currency: inv.currency,
        status: inv.status,
        issuedAt: new Date(inv.issuedAt),
        dueAt: new Date(inv.dueAt),
        paidAt: inv.paidAt ? new Date(inv.paidAt) : undefined,
      },
    });
  }

  // 7. Goods Receipts
  for (const grn of diffChanged(before.goodsReceipts, after.goodsReceipts)) {
    await tx.goodsReceipt.upsert({
      where: { id: grn.id },
      update: { status: grn.status, postedAt: grn.postedAt ? new Date(grn.postedAt) : null, idempotencyKey: grn.idempotencyKey ?? null },
      create: {
        id: grn.id,
        organizationId: grn.organizationId,
        purchaseOrderId: grn.purchaseOrderId,
        warehouseId: grn.warehouseId,
        receiptNumber: grn.receiptNumber,
        status: grn.status,
        receivedById: grn.receivedById,
        postedAt: grn.postedAt ? new Date(grn.postedAt) : undefined,
        idempotencyKey: grn.idempotencyKey ?? undefined,
        notes: grn.notes ?? undefined,
      },
    });
    for (const item of grn.items) {
      await tx.goodsReceiptItem.upsert({
        where: { id: item.id },
        update: {},
        create: {
          id: item.id,
          goodsReceiptId: grn.id,
          poItemId: item.poItemId,
          materialId: item.materialId,
          binId: item.binId ?? undefined,
          lotNumber: item.lotNumber,
          receivedQty: item.receivedQty,
          acceptedQty: item.acceptedQty,
          rejectedQty: item.rejectedQty,
          rejectionReason: item.rejectionReason ?? undefined,
        },
      });
    }
  }

  // 8. Work Orders & Batches (before lots/reservations/consumptions for FKs)
  for (const wo of diffChanged(before.workOrders, after.workOrders)) {
    await tx.workOrder.upsert({
      where: { id: wo.id },
      update: {
        status: wo.status,
        producedQty: wo.producedQty,
        scrapQty: wo.scrapQty,
        actualStart: wo.actualStart ? new Date(wo.actualStart) : null,
        actualEnd: wo.actualEnd ? new Date(wo.actualEnd) : null,
      },
      create: {
        id: wo.id,
        organizationId: wo.organizationId,
        plantId: wo.plantId,
        warehouseId: wo.warehouseId,
        workOrderNumber: wo.workOrderNumber,
        productId: wo.productId,
        bomVersionId: wo.bomVersionId,
        plannedQty: wo.plannedQty,
        producedQty: wo.producedQty,
        scrapQty: wo.scrapQty,
        status: wo.status,
        priority: wo.priority,
        scheduledStart: wo.scheduledStart ? new Date(wo.scheduledStart) : undefined,
        scheduledEnd: wo.scheduledEnd ? new Date(wo.scheduledEnd) : undefined,
        actualStart: wo.actualStart ? new Date(wo.actualStart) : undefined,
        actualEnd: wo.actualEnd ? new Date(wo.actualEnd) : undefined,
        createdById: wo.createdById,
      },
    });
  }

  for (const batch of diffChanged(before.batches, after.batches)) {
    await tx.productionBatch.upsert({
      where: { id: batch.id },
      update: {
        status: batch.status,
        outputQty: batch.outputQty,
        scrapQty: batch.scrapQty,
        completedAt: batch.completedAt ? new Date(batch.completedAt) : null,
      },
      create: {
        id: batch.id,
        organizationId: batch.organizationId,
        workOrderId: batch.workOrderId,
        batchNumber: batch.batchNumber,
        status: batch.status,
        outputQty: batch.outputQty,
        scrapQty: batch.scrapQty,
        startedAt: new Date(batch.startedAt),
        completedAt: batch.completedAt ? new Date(batch.completedAt) : undefined,
      },
    });
  }

  // 9. Lots, Balances, Append-only Ledger, Transfers, Reservations, Consumptions
  for (const lot of diffChanged(before.lots, after.lots)) {
    await tx.inventoryLot.upsert({
      where: { id: lot.id },
      update: { status: lot.status },
      create: {
        id: lot.id,
        materialId: lot.materialId,
        lotNumber: lot.lotNumber,
        supplierId: lot.supplierId ?? undefined,
        goodsReceiptItemId: lot.goodsReceiptItemId ?? undefined,
        productionBatchId: lot.productionBatchId ?? undefined,
        manufacturedAt: lot.manufacturedAt ? new Date(lot.manufacturedAt) : undefined,
        status: lot.status,
      },
    });
  }

  for (const bal of diffChanged(before.balances, after.balances)) {
    await tx.inventoryBalance.upsert({
      where: { id: bal.id },
      update: {
        quantityOnHand: bal.quantityOnHand,
        quantityReserved: bal.quantityReserved,
        unitCost: bal.unitCost,
      },
      create: {
        id: bal.id,
        materialId: bal.materialId,
        warehouseId: bal.warehouseId,
        binId: bal.binId ?? undefined,
        lotId: bal.lotId ?? undefined,
        quantityOnHand: bal.quantityOnHand,
        quantityReserved: bal.quantityReserved,
        unitCost: bal.unitCost,
      },
    });
  }

  // Ledger is strictly append-only (INSERT only)
  for (const led of diffCreated(before.ledger, after.ledger)) {
    await tx.inventoryLedger.create({
      data: {
        id: led.id,
        organizationId: led.organizationId,
        materialId: led.materialId,
        warehouseId: led.warehouseId,
        binId: led.binId ?? undefined,
        lotId: led.lotId ?? undefined,
        movementType: led.movementType,
        quantity: led.quantity,
        uomId: led.uomId,
        unitCost: led.unitCost,
        referenceType: led.referenceType,
        referenceId: led.referenceId,
        reason: led.reason ?? undefined,
        idempotencyKey: led.idempotencyKey ?? undefined,
        performedById: led.performedById,
        occurredAt: new Date(led.occurredAt),
      },
    });
  }

  for (const tr of diffChanged(before.transfers, after.transfers)) {
    await tx.stockTransfer.upsert({
      where: { id: tr.id },
      update: { status: tr.status, completedAt: tr.completedAt ? new Date(tr.completedAt) : null },
      create: {
        id: tr.id,
        organizationId: tr.organizationId,
        fromWarehouseId: tr.fromWarehouseId,
        toWarehouseId: tr.toWarehouseId,
        transferNumber: tr.transferNumber,
        status: tr.status,
        createdById: tr.createdById,
        completedAt: tr.completedAt ? new Date(tr.completedAt) : undefined,
      },
    });
    for (const item of tr.items) {
      await tx.stockTransferItem.upsert({
        where: { id: item.id },
        update: {},
        create: {
          id: item.id,
          stockTransferId: tr.id,
          materialId: item.materialId,
          fromBinId: item.fromBinId ?? undefined,
          toBinId: item.toBinId ?? undefined,
          lotId: item.lotId ?? undefined,
          quantity: item.quantity,
        },
      });
    }
  }

  for (const resv of diffChanged(before.reservations, after.reservations)) {
    await tx.materialReservation.upsert({
      where: { id: resv.id },
      update: {
        requiredQty: resv.requiredQty,
        reservedQty: resv.reservedQty,
        issuedQty: resv.issuedQty,
        consumedQty: resv.consumedQty,
        status: resv.status,
      },
      create: {
        id: resv.id,
        workOrderId: resv.workOrderId,
        materialId: resv.materialId,
        warehouseId: resv.warehouseId,
        requiredQty: resv.requiredQty,
        reservedQty: resv.reservedQty,
        issuedQty: resv.issuedQty,
        consumedQty: resv.consumedQty,
        status: resv.status,
        idempotencyKey: resv.idempotencyKey ?? undefined,
      },
    });
  }

  for (const cons of diffCreated(before.consumptions, after.consumptions)) {
    await tx.materialConsumption.create({
      data: {
        id: cons.id,
        workOrderId: cons.workOrderId,
        productionBatchId: cons.productionBatchId ?? undefined,
        materialReservationId: cons.materialReservationId ?? undefined,
        materialId: cons.materialId,
        warehouseId: cons.warehouseId,
        lotId: cons.lotId ?? undefined,
        issuedQty: cons.issuedQty,
        consumedQty: cons.consumedQty,
        returnedQty: cons.returnedQty,
        performedById: cons.performedById,
        consumedAt: new Date(cons.consumedAt),
      },
    });
  }

  // 10. Quality Inspections & Holds
  for (const qi of diffChanged(before.inspections, after.inspections)) {
    await tx.qualityInspection.upsert({
      where: { id: qi.id },
      update: { status: qi.status, notes: qi.notes ?? null },
      create: {
        id: qi.id,
        organizationId: qi.organizationId,
        inspectionNumber: qi.inspectionNumber,
        inspectionType: qi.inspectionType,
        goodsReceiptId: qi.goodsReceiptId ?? undefined,
        productionBatchId: qi.productionBatchId ?? undefined,
        lotId: qi.lotId ?? undefined,
        status: qi.status,
        inspectorId: qi.inspectorId ?? undefined,
        inspectedAt: qi.inspectedAt ? new Date(qi.inspectedAt) : undefined,
        notes: qi.notes ?? undefined,
      },
    });
    for (const item of qi.items) {
      await tx.qualityInspectionItem.upsert({
        where: { id: item.id },
        update: {},
        create: { ...item, inspectionId: qi.id },
      });
    }
    for (const def of qi.defects) {
      await tx.qualityDefect.upsert({
        where: { id: def.id },
        update: {},
        create: { ...def, inspectionId: qi.id },
      });
    }
  }

  for (const hold of diffChanged(before.qualityHolds, after.qualityHolds)) {
    await tx.qualityHold.upsert({
      where: { id: hold.id },
      update: { status: hold.status },
      create: {
        id: hold.id,
        organizationId: hold.organizationId,
        inspectionId: hold.inspectionId ?? undefined,
        productionBatchId: hold.productionBatchId ?? undefined,
        lotId: hold.lotId ?? undefined,
        reason: hold.reason,
        status: hold.status,
        placedById: hold.placedById,
        placedAt: new Date(hold.placedAt),
      },
    });
    for (const rel of hold.releases) {
      await tx.qualityRelease.upsert({
        where: { id: rel.id },
        update: {},
        create: {
          id: rel.id,
          qualityHoldId: hold.id,
          releasedById: rel.releasedById,
          decision: rel.decision,
          notes: rel.notes ?? undefined,
          releasedAt: new Date(rel.releasedAt),
        },
      });
    }
  }

  // 11. Dispatch Orders, Shipments & Confirmations
  for (const dsp of diffChanged(before.dispatchOrders, after.dispatchOrders)) {
    await tx.dispatchOrder.upsert({
      where: { id: dsp.id },
      update: { status: dsp.status, dispatchedAt: dsp.dispatchedAt ? new Date(dsp.dispatchedAt) : null },
      create: {
        id: dsp.id,
        organizationId: dsp.organizationId,
        warehouseId: dsp.warehouseId,
        dispatchNumber: dsp.dispatchNumber,
        customerName: dsp.customerName,
        destinationAddress: dsp.destinationAddress,
        status: dsp.status,
        createdById: dsp.createdById,
        dispatchedAt: dsp.dispatchedAt ? new Date(dsp.dispatchedAt) : undefined,
      },
    });
    for (const item of dsp.items) {
      await tx.dispatchItem.upsert({
        where: { id: item.id },
        update: {},
        create: {
          id: item.id,
          dispatchOrderId: dsp.id,
          productId: item.productId,
          materialId: item.materialId,
          productionBatchId: item.productionBatchId ?? undefined,
          lotId: item.lotId ?? undefined,
          quantity: item.quantity,
        },
      });
    }
    if (dsp.shipment) {
      await tx.shipment.upsert({
        where: { id: dsp.shipment.id },
        update: { status: dsp.shipment.status },
        create: {
          id: dsp.shipment.id,
          dispatchOrderId: dsp.id,
          carrierName: dsp.shipment.carrierName,
          trackingNumber: dsp.shipment.trackingNumber,
          providerType: dsp.shipment.providerType,
          status: dsp.shipment.status,
          shippedAt: new Date(dsp.shipment.shippedAt),
          estimatedDelivery: dsp.shipment.estimatedDelivery ? new Date(dsp.shipment.estimatedDelivery) : undefined,
        },
      });
      for (const evt of dsp.shipment.trackingEvents) {
        await tx.shipmentTracking.upsert({
          where: { id: evt.id },
          update: {},
          create: {
            id: evt.id,
            shipmentId: dsp.shipment.id,
            status: evt.status,
            location: evt.location,
            details: evt.details ?? undefined,
            occurredAt: new Date(evt.occurredAt),
          },
        });
      }
    }
    if (dsp.deliveryConfirmation && dsp.shipment) {
      await tx.deliveryConfirmation.upsert({
        where: { id: dsp.deliveryConfirmation.id },
        update: {},
        create: {
          id: dsp.deliveryConfirmation.id,
          dispatchOrderId: dsp.id,
          shipmentId: dsp.shipment.id,
          receivedBy: dsp.deliveryConfirmation.receivedBy,
          signedAt: new Date(dsp.deliveryConfirmation.signedAt),
          notes: dsp.deliveryConfirmation.notes ?? undefined,
        },
      });
    }
  }

  // 12. Downtimes, Integration Logs, Webhooks, Idempotency & Audit Logs
  for (const dt of diffCreated(before.downtimes, after.downtimes)) {
    await tx.productionDowntime.create({
      data: {
        id: dt.id,
        plantId: dt.plantId,
        workOrderId: dt.workOrderId ?? undefined,
        workCenter: dt.workCenter,
        reasonCode: dt.reasonCode,
        description: dt.description,
        startedAt: new Date(dt.startedAt),
        endedAt: new Date(dt.endedAt),
        durationMinutes: dt.durationMinutes,
      },
    });
  }

  for (const il of diffCreated(before.integrationLogs, after.integrationLogs)) {
    await tx.integrationLog.create({
      data: {
        id: il.id,
        integrationConfigId: il.integrationConfigId,
        direction: il.direction,
        status: il.status,
        requestPayload: (il.requestPayload as Prisma.InputJsonValue) ?? undefined,
        responsePayload: (il.responsePayload as Prisma.InputJsonValue) ?? undefined,
        errorMessage: il.errorMessage ?? undefined,
        durationMs: il.durationMs,
        createdAt: new Date(il.createdAt),
      },
    });
  }

  for (const wh of diffChanged(before.webhookEvents, after.webhookEvents)) {
    await tx.webhookEvent.upsert({
      where: { id: wh.id },
      update: {
        status: wh.status,
        retryCount: wh.retryCount,
        lastError: wh.lastError ?? null,
        processedAt: wh.processedAt ? new Date(wh.processedAt) : null,
      },
      create: {
        id: wh.id,
        organizationId: wh.organizationId,
        source: wh.source,
        eventType: wh.eventType,
        externalEventId: wh.externalEventId,
        signatureValid: wh.signatureValid,
        payload: (wh.payload as Prisma.InputJsonValue) ?? {},
        status: wh.status,
        retryCount: wh.retryCount,
        lastError: wh.lastError ?? undefined,
        processedAt: wh.processedAt ? new Date(wh.processedAt) : undefined,
      },
    });
  }

  const beforeIdempKeys = new Set(before.idempotencyRecords.map((r) => `${r.key}::${r.endpoint}`));
  for (const idemp of after.idempotencyRecords) {
    if (!beforeIdempKeys.has(`${idemp.key}::${idemp.endpoint}`)) {
      await tx.idempotencyRecord.create({
        data: {
          key: idemp.key,
          endpoint: idemp.endpoint,
          actorId: idemp.actorId,
          statusCode: idemp.statusCode,
          responseBody: (idemp.responseBody as Prisma.InputJsonValue) ?? {},
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    }
  }

  for (const aud of diffCreated(before.auditLogs, after.auditLogs)) {
    await tx.auditLog.create({
      data: {
        id: aud.id,
        organizationId: aud.organizationId,
        actorId: aud.actorId ?? undefined,
        action: aud.action,
        entityType: aud.entityType,
        entityId: aud.entityId,
        requestId: aud.requestId ?? undefined,
        ipAddress: aud.ipAddress ?? undefined,
        beforeData: (aud.beforeData as Prisma.InputJsonValue) ?? undefined,
        afterData: (aud.afterData as Prisma.InputJsonValue) ?? undefined,
        metadata: (aud.metadata as Prisma.InputJsonValue) ?? undefined,
        createdAt: new Date(aud.createdAt),
      },
    });
  }

  for (const sa of diffCreated(before.stockAdjustments, after.stockAdjustments)) {
    await tx.stockAdjustment.create({
      data: {
        id: sa.id,
        organizationId: sa.organizationId,
        warehouseId: sa.warehouseId,
        materialId: sa.materialId,
        binId: sa.binId ?? undefined,
        lotId: sa.lotId ?? undefined,
        adjustmentType: sa.adjustmentType,
        quantityDelta: sa.quantityDelta,
        reason: sa.reason,
        createdById: sa.createdById,
        approvedById: sa.approvedById ?? undefined,
        createdAt: new Date(sa.createdAt),
      },
    });
  }

  for (const pv of diffChanged(before.productVariants, after.productVariants)) {
    await tx.productVariant.upsert({
      where: { id: pv.id },
      update: { name: pv.name, attributes: (pv.attributes as Prisma.InputJsonValue) ?? undefined },
      create: {
        id: pv.id,
        productId: pv.productId,
        sku: pv.sku,
        name: pv.name,
        attributes: (pv.attributes as Prisma.InputJsonValue) ?? undefined,
      },
    });
  }

  for (const op of diffChanged(before.workOrderOperations, after.workOrderOperations)) {
    await tx.workOrderOperation.upsert({
      where: { id: op.id },
      update: { actualMinutes: op.actualMinutes ?? undefined, status: op.status },
      create: {
        id: op.id,
        workOrderId: op.workOrderId,
        sequence: op.sequence,
        operationName: op.operationName,
        workCenter: op.workCenter,
        plannedMinutes: op.plannedMinutes,
        actualMinutes: op.actualMinutes ?? undefined,
        status: op.status,
      },
    });
  }

  for (const po of diffCreated(before.productionOutputs, after.productionOutputs)) {
    await tx.productionOutput.create({
      data: {
        id: po.id,
        productionBatchId: po.productionBatchId,
        materialId: po.materialId,
        warehouseId: po.warehouseId,
        binId: po.binId ?? undefined,
        lotId: po.lotId ?? undefined,
        quantity: po.quantity,
        recordedById: po.recordedById,
        recordedAt: new Date(po.recordedAt),
      },
    });
  }

  for (const ps of diffCreated(before.productionScraps, after.productionScraps)) {
    await tx.productionScrap.create({
      data: {
        id: ps.id,
        productionBatchId: ps.productionBatchId,
        materialId: ps.materialId,
        quantity: ps.quantity,
        reason: ps.reason,
        recordedById: ps.recordedById,
        recordedAt: new Date(ps.recordedAt),
      },
    });
  }

  for (const qp of diffChanged(before.qualityPlans, after.qualityPlans)) {
    await tx.qualityPlan.upsert({
      where: { id: qp.id },
      update: { name: qp.name, isActive: qp.isActive, criteria: (qp.criteria as Prisma.InputJsonValue) ?? {} },
      create: {
        id: qp.id,
        organizationId: qp.organizationId,
        name: qp.name,
        inspectionType: qp.inspectionType,
        productId: qp.productId ?? undefined,
        materialId: qp.materialId ?? undefined,
        criteria: (qp.criteria as Prisma.InputJsonValue) ?? {},
        isActive: qp.isActive,
      },
    });
  }

  for (const ij of diffChanged(before.importJobs, after.importJobs)) {
    await tx.importJob.upsert({
      where: { id: ij.id },
      update: { status: ij.status, successRows: ij.successRows ?? 0, failedRows: ij.failedRows ?? 0 },
      create: {
        id: ij.id,
        organizationId: ij.organizationId,
        jobType: ij.jobType,
        fileName: ij.fileName ?? 'upload.csv',
        status: ij.status,
        totalRows: ij.totalRows ?? 0,
        successRows: ij.successRows ?? 0,
        failedRows: ij.failedRows ?? 0,
        errorReport: (ij.errorReport as Prisma.InputJsonValue) ?? undefined,
        createdById: ij.createdById,
      },
    });
  }

  for (const ej of diffChanged(before.exportJobs, after.exportJobs)) {
    await tx.exportJob.upsert({
      where: { id: ej.id },
      update: { status: ej.status, fileUrl: ej.fileUrl ?? undefined },
      create: {
        id: ej.id,
        organizationId: ej.organizationId,
        jobType: ej.jobType,
        format: ej.format ?? 'CSV',
        status: ej.status,
        fileUrl: ej.fileUrl ?? undefined,
        createdById: ej.createdById,
      },
    });
  }

  for (const bj of diffChanged(before.backgroundJobLogs, after.backgroundJobLogs)) {
    await tx.backgroundJobLog.upsert({
      where: { id: bj.id },
      update: { status: bj.status, attempts: bj.attempts, errorMessage: bj.errorMessage ?? undefined },
      create: {
        id: bj.id,
        queueName: bj.queueName,
        jobId: bj.jobId,
        jobName: bj.jobName,
        status: bj.status,
        attempts: bj.attempts,
        payload: (bj.payload as Prisma.InputJsonValue) ?? undefined,
        errorMessage: bj.errorMessage ?? undefined,
        completedAt: bj.completedAt ? new Date(bj.completedAt) : undefined,
      },
    });
  }
}

export async function runPrismaTransaction<T>(
  prismaClient: PrismaClient,
  lockKeys: string[],
  fn: (db: SeedDataset) => Promise<T> | T,
): Promise<{ result: T; dataset: SeedDataset }> {
  const balPairs = lockKeys
    .filter((k) => k.startsWith('bal:'))
    .map((k) => {
      const [, materialId, warehouseId] = k.split(':');
      return { materialId, warehouseId };
    });

  return prismaClient.$transaction(
    async (tx) => {
      if (balPairs.length > 0) {
        await lockInventoryRowsForUpdate(tx, balPairs);
      }
      const before = await hydrateFromPostgres(tx);
      const working = structuredClone(before);
      const result = await fn(working);
      await persistDeltaToPostgres(tx, before, working);
      return { result, dataset: working };
    },
    { timeout: 15000 },
  );
}
