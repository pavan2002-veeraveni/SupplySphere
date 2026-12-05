import { PrismaClient, RoleName } from '@prisma/client';
import { createInitialSeedDataset, ROLE_PERMISSIONS } from '../src/database/seed-data.js';

const prisma = new PrismaClient();

export async function runSeed(client: PrismaClient = prisma) {
  const seed = createInitialSeedDataset();

  await client.organization.upsert({
    where: { id: seed.organization.id },
    update: { name: seed.organization.name },
    create: seed.organization,
  });

  for (const plant of seed.plants) {
    await client.plant.upsert({
      where: { id: plant.id },
      update: { name: plant.name, location: plant.location },
      create: plant,
    });
  }

  for (const uom of seed.uoms) {
    await client.unitOfMeasure.upsert({
      where: { id: uom.id },
      update: { name: uom.name, symbol: uom.symbol },
      create: uom,
    });
  }

  for (const conv of seed.unitConversions) {
    await client.unitConversion.upsert({
      where: { id: conv.id },
      update: { factor: conv.factor },
      create: conv,
    });
  }

  for (const cat of seed.categories) {
    await client.materialCategory.upsert({
      where: { id: cat.id },
      update: { name: cat.name },
      create: cat,
    });
  }

  const allPermCodes = Array.from(new Set(Object.values(ROLE_PERMISSIONS).flat()));
  for (const code of allPermCodes) {
    const [moduleName = 'system', action = 'manage'] = code.split(':');
    await client.permission.upsert({
      where: { code },
      update: {},
      create: { code, module: moduleName, action, description: `Permission ${code}` },
    });
  }

  const roleEntries = Object.entries(ROLE_PERMISSIONS) as Array<[RoleName, string[]]>;
  for (const [roleName, permCodes] of roleEntries) {
    const role = await client.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, description: `SupplySphere ${roleName} role` },
    });
    for (const code of permCodes) {
      const perm = await client.permission.findUnique({ where: { code } });
      if (perm) {
        await client.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
          update: {},
          create: { roleId: role.id, permissionId: perm.id },
        });
      }
    }
  }

  for (const sup of seed.suppliers) {
    await client.supplier.upsert({
      where: { id: sup.id },
      update: { status: sup.status, rating: sup.rating },
      create: {
        id: sup.id,
        organizationId: sup.organizationId,
        code: sup.code,
        name: sup.name,
        category: sup.category,
        status: sup.status,
        taxId: sup.taxId ?? undefined,
        paymentTerms: sup.paymentTerms,
        leadTimeDays: sup.leadTimeDays,
        rating: sup.rating,
      },
    });
    for (const c of sup.contacts) {
      await client.supplierContact.upsert({
        where: { id: c.id },
        update: {},
        create: { id: c.id, supplierId: sup.id, name: c.name, email: c.email, phone: c.phone, role: c.role, isPrimary: c.isPrimary },
      });
    }
    for (const a of sup.addresses) {
      await client.supplierAddress.upsert({
        where: { id: a.id },
        update: {},
        create: { id: a.id, supplierId: sup.id, type: a.type, line1: a.line1, city: a.city, country: a.country, isPrimary: a.isPrimary },
      });
    }
    for (const d of sup.documents) {
      await client.supplierDocument.upsert({
        where: { id: d.id },
        update: {},
        create: {
          id: d.id,
          supplierId: sup.id,
          docType: d.docType,
          title: d.title,
          fileUrl: d.fileUrl,
          expiresAt: d.expiresAt ? new Date(d.expiresAt) : undefined,
        },
      });
    }
  }

  for (const wh of seed.warehouses) {
    await client.warehouse.upsert({
      where: { id: wh.id },
      update: { name: wh.name },
      create: {
        id: wh.id,
        organizationId: wh.organizationId,
        plantId: wh.plantId,
        code: wh.code,
        name: wh.name,
        isActive: wh.isActive,
      },
    });
    for (const bin of wh.bins) {
      await client.warehouseBin.upsert({
        where: { id: bin.id },
        update: { zone: bin.zone },
        create: bin,
      });
    }
  }

  for (const usr of seed.users) {
    await client.user.upsert({
      where: { id: usr.id },
      update: { approvalLimit: usr.approvalLimit, isActive: usr.isActive },
      create: {
        id: usr.id,
        organizationId: usr.organizationId,
        supplierId: usr.supplierId ?? undefined,
        email: usr.email,
        passwordHash: usr.passwordHash,
        firstName: usr.firstName,
        lastName: usr.lastName,
        approvalLimit: usr.approvalLimit,
        isActive: usr.isActive,
        tokenVersion: usr.tokenVersion,
      },
    });

    for (const roleName of usr.roles) {
      const role = await client.role.findUnique({ where: { name: roleName } });
      if (role) {
        await client.userRole.upsert({
          where: { userId_roleId: { userId: usr.id, roleId: role.id } },
          update: {},
          create: { userId: usr.id, roleId: role.id },
        });
      }
    }

    for (const plantId of usr.plantIds) {
      await client.userPlantAccess.upsert({
        where: { userId_plantId: { userId: usr.id, plantId } },
        update: {},
        create: { userId: usr.id, plantId },
      });
    }

    for (const warehouseId of usr.warehouseIds) {
      await client.userWarehouseAccess.upsert({
        where: { userId_warehouseId: { userId: usr.id, warehouseId } },
        update: {},
        create: { userId: usr.id, warehouseId },
      });
    }
  }

  for (const mat of seed.materials) {
    await client.material.upsert({
      where: { id: mat.id },
      update: { standardCost: mat.standardCost, reorderPoint: mat.reorderPoint },
      create: {
        id: mat.id,
        organizationId: mat.organizationId,
        categoryId: mat.categoryId,
        uomId: mat.uomId,
        sku: mat.sku,
        name: mat.name,
        description: mat.description ?? undefined,
        type: mat.type,
        standardCost: mat.standardCost,
        reorderPoint: mat.reorderPoint,
        safetyStock: mat.safetyStock,
        leadTimeDays: mat.leadTimeDays,
        isActive: mat.isActive,
      },
    });
  }

  for (const prod of seed.products) {
    await client.product.upsert({
      where: { id: prod.id },
      update: { name: prod.name },
      create: {
        id: prod.id,
        organizationId: prod.organizationId,
        sku: prod.sku,
        name: prod.name,
        description: prod.description ?? undefined,
        uomId: prod.uomId,
        materialId: prod.materialId ?? undefined,
        isActive: prod.isActive,
      },
    });
  }

  for (const bom of seed.bomHeaders) {
    await client.bomHeader.upsert({
      where: { id: bom.id },
      update: { name: bom.name },
      create: {
        id: bom.id,
        organizationId: bom.organizationId,
        productId: bom.productId,
        code: bom.code,
        name: bom.name,
      },
    });
    for (const ver of bom.versions) {
      await client.bomVersion.upsert({
        where: { id: ver.id },
        update: { status: ver.status, isActive: ver.isActive },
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
        await client.bomComponent.upsert({
          where: { id: comp.id },
          update: { quantityPerUnit: comp.quantityPerUnit },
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

  for (const reqItem of seed.requisitions) {
    await client.purchaseRequisition.upsert({
      where: { id: reqItem.id },
      update: { status: reqItem.status },
      create: {
        id: reqItem.id,
        organizationId: reqItem.organizationId,
        plantId: reqItem.plantId,
        requisitionNumber: reqItem.requisitionNumber,
        requestedById: reqItem.requestedById,
        status: reqItem.status,
        neededByDate: reqItem.neededByDate ? new Date(reqItem.neededByDate) : undefined,
        notes: reqItem.notes ?? undefined,
        itemsJson: reqItem.items,
      },
    });
  }

  for (const po of seed.purchaseOrders) {
    await client.purchaseOrder.upsert({
      where: { id: po.id },
      update: { status: po.status, totalAmount: po.totalAmount },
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
      await client.purchaseOrderItem.upsert({
        where: { id: item.id },
        update: { receivedQty: item.receivedQty, rejectedQty: item.rejectedQty },
        create: item,
      });
    }
    for (const app of po.approvals) {
      await client.purchaseApproval.upsert({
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
    for (const hist of po.statusHistory) {
      await client.purchaseOrderStatusHistory.upsert({
        where: { id: hist.id },
        update: {},
        create: {
          id: hist.id,
          purchaseOrderId: po.id,
          fromStatus: hist.fromStatus ?? undefined,
          toStatus: hist.toStatus,
          changedById: hist.changedById,
          reason: hist.reason ?? undefined,
          changedAt: new Date(hist.changedAt),
        },
      });
    }
  }

  for (const grn of seed.goodsReceipts) {
    await client.goodsReceipt.upsert({
      where: { id: grn.id },
      update: { status: grn.status },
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
      await client.goodsReceiptItem.upsert({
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

  for (const inv of seed.supplierInvoices) {
    await client.supplierInvoice.upsert({
      where: { id: inv.id },
      update: { status: inv.status },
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

  // Work orders & Production batches must exist before InventoryLot.productionBatchId FK
  for (const wo of seed.workOrders) {
    await client.workOrder.upsert({
      where: { id: wo.id },
      update: { status: wo.status, producedQty: wo.producedQty, scrapQty: wo.scrapQty },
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

  for (const batch of seed.batches) {
    await client.productionBatch.upsert({
      where: { id: batch.id },
      update: { status: batch.status, outputQty: batch.outputQty, scrapQty: batch.scrapQty },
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

  for (const lot of seed.lots) {
    await client.inventoryLot.upsert({
      where: { id: lot.id },
      update: { status: lot.status },
      create: {
        id: lot.id,
        materialId: lot.materialId,
        lotNumber: lot.lotNumber,
        supplierId: lot.supplierId ?? undefined,
        goodsReceiptItemId: lot.goodsReceiptItemId ?? undefined,
        productionBatchId: lot.productionBatchId ?? undefined,
        status: lot.status,
        createdAt: new Date(lot.createdAt),
      },
    });
  }

  for (const bal of seed.balances) {
    await client.inventoryBalance.upsert({
      where: { id: bal.id },
      update: { quantityOnHand: bal.quantityOnHand, quantityReserved: bal.quantityReserved, unitCost: bal.unitCost },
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

  for (const led of seed.ledger) {
    await client.inventoryLedger.upsert({
      where: { id: led.id },
      update: {},
      create: {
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

  for (const cons of seed.consumptions) {
    await client.materialConsumption.upsert({
      where: { id: cons.id },
      update: {},
      create: {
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

  for (const qi of seed.inspections) {
    await client.qualityInspection.upsert({
      where: { id: qi.id },
      update: { status: qi.status },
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
      await client.qualityInspectionItem.upsert({
        where: { id: item.id },
        update: {},
        create: { id: item.id, inspectionId: qi.id, parameterName: item.parameterName, expectedSpec: item.expectedSpec, measuredValue: item.measuredValue, passed: item.passed },
      });
    }
    for (const def of qi.defects) {
      await client.qualityDefect.upsert({
        where: { id: def.id },
        update: {},
        create: { id: def.id, inspectionId: qi.id, defectCode: def.defectCode, severity: def.severity, quantity: def.quantity, description: def.description },
      });
    }
  }

  for (const hold of seed.qualityHolds) {
    await client.qualityHold.upsert({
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
  }

  for (const dsp of seed.dispatchOrders) {
    await client.dispatchOrder.upsert({
      where: { id: dsp.id },
      update: { status: dsp.status },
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
      await client.dispatchItem.upsert({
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
      await client.shipment.upsert({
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
        await client.shipmentTracking.upsert({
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
    if (dsp.deliveryConfirmation) {
      await client.deliveryConfirmation.upsert({
        where: { id: dsp.deliveryConfirmation.id },
        update: {},
        create: {
          id: dsp.deliveryConfirmation.id,
          dispatchOrderId: dsp.id,
          shipmentId: dsp.shipment!.id,
          receivedBy: dsp.deliveryConfirmation.receivedBy,
          signedAt: new Date(dsp.deliveryConfirmation.signedAt),
          notes: dsp.deliveryConfirmation.notes ?? undefined,
        },
      });
    }
  }

  for (const dt of seed.downtimes) {
    await client.productionDowntime.upsert({
      where: { id: dt.id },
      update: {},
      create: {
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

  for (const cfg of seed.integrationConfigs) {
    await client.integrationConfig.upsert({
      where: { id: cfg.id },
      update: { isActive: cfg.isActive },
      create: cfg,
    });
  }

  for (const aud of seed.auditLogs) {
    await client.auditLog.upsert({
      where: { id: aud.id },
      update: {},
      create: {
        id: aud.id,
        organizationId: aud.organizationId,
        actorId: aud.actorId ?? undefined,
        action: aud.action,
        entityType: aud.entityType,
        entityId: aud.entityId,
        requestId: aud.requestId ?? undefined,
        afterData: aud.afterData as object | undefined,
        createdAt: new Date(aud.createdAt),
      },
    });
  }

  for (const pv of seed.productVariants) {
    await client.productVariant.upsert({
      where: { id: pv.id },
      update: {},
      create: {
        id: pv.id,
        productId: pv.productId,
        sku: pv.sku,
        name: pv.name,
        attributes: (pv.attributes as object) ?? undefined,
      },
    });
  }

  for (const op of seed.workOrderOperations) {
    await client.workOrderOperation.upsert({
      where: { id: op.id },
      update: {},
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

  for (const po of seed.productionOutputs) {
    await client.productionOutput.upsert({
      where: { id: po.id },
      update: {},
      create: {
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

  for (const ps of seed.productionScraps) {
    await client.productionScrap.upsert({
      where: { id: ps.id },
      update: {},
      create: {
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

  for (const qp of seed.qualityPlans) {
    await client.qualityPlan.upsert({
      where: { id: qp.id },
      update: {},
      create: {
        id: qp.id,
        organizationId: qp.organizationId,
        name: qp.name,
        inspectionType: qp.inspectionType,
        productId: qp.productId ?? undefined,
        materialId: qp.materialId ?? undefined,
        criteria: (qp.criteria as object) ?? {},
        isActive: qp.isActive,
      },
    });
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  runSeed()
    .then(() => console.log('SupplySphere full PostgreSQL seed completed successfully.'))
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
