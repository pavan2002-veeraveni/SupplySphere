import { Router } from 'express';
import { env } from '../../config/env.js';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { addMoney, addQty, mulQty, subQty } from '../../utils/decimal.js';
import { sendSuccess } from '../../utils/response.js';

export const planningRouter = Router();
planningRouter.use(authenticationMiddleware);

async function callFastApi<T>(path: string, init?: RequestInit, requestId?: string): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(`${env.PLANNING_SERVICE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': env.INTERNAL_SERVICE_SECRET,
        ...(requestId ? { 'X-Request-Id': requestId } : {}),
        ...(init?.headers ?? {}),
      },
    });
    clearTimeout(timer);
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: T };
    return json.data ?? null;
  } catch {
    return null;
  }
}

function buildMrpSnapshotPayload(demands: Array<{ productId: string; quantity: number; bomVersionId?: string }>) {
  const db = dbStore.data;
  const openIncomingByMat = new Map<string, number>();
  for (const po of db.purchaseOrders) {
    if (['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      for (const item of po.items) {
        const rem = subQty(item.orderedQty, item.receivedQty);
        if (rem > 0) {
          openIncomingByMat.set(item.materialId, addQty(openIncomingByMat.get(item.materialId) ?? 0, rem));
        }
      }
    }
  }

  const uomCodeById = new Map(db.uoms.map((u) => [u.id, u.code]));

  return {
    demands: demands.map((d) => ({
      product_id: d.productId,
      bom_version_id: d.bomVersionId ?? null,
      quantity: d.quantity,
    })),
    bom_definitions: db.bomHeaders.flatMap((hdr) =>
      hdr.versions.map((ver) => ({
        product_id: hdr.productId,
        bom_version_id: ver.id,
        version_number: ver.versionNumber,
        is_approved: ver.status === 'APPROVED',
        components: ver.components.map((c) => ({
          material_id: c.materialId,
          uom: uomCodeById.get(c.uomId) ?? 'EA',
          quantity_per_unit: c.quantityPerUnit,
          scrap_factor: c.scrapFactor,
        })),
      })),
    ),
    materials: db.materials.map((m) => {
      const balances = db.balances.filter((b) => b.materialId === m.id);
      const onHand = balances.reduce((acc, b) => addQty(acc, b.quantityOnHand), 0);
      const reserved = balances.reduce((acc, b) => addQty(acc, b.quantityReserved), 0);
      return {
        material_id: m.id,
        sku: m.sku,
        name: m.name,
        uom: uomCodeById.get(m.uomId) ?? 'EA',
        on_hand_qty: onHand,
        reserved_qty: reserved,
        incoming_po_qty: openIncomingByMat.get(m.id) ?? 0,
        safety_stock: m.safetyStock,
        reorder_point: m.reorderPoint,
        min_order_qty: 10,
        lead_time_days: m.leadTimeDays,
        unit_cost: m.standardCost,
      };
    }),
    unit_conversions: db.unitConversions.map((c) => ({
      from_uom: uomCodeById.get(c.fromUomId) ?? 'G',
      to_uom: uomCodeById.get(c.toUomId) ?? 'KG',
      factor: c.factor,
    })),
  };
}

/**
 * Executive Dashboard KPI aggregation directly from authoritative transactional records.
 */
planningRouter.get('/dashboard-summary', (req, res) => {
  const orgId = req.user!.organizationId;
  const db = dbStore.data;
  const isSupplier = req.user!.roles.includes('SUPPLIER');
  const supplierScopeId = isSupplier ? (req.user!.supplierId ?? '__NONE__') : null;

  const suppliers = db.suppliers.filter(
    (s) => s.organizationId === orgId && (!supplierScopeId || s.id === supplierScopeId),
  );
  const pos = db.purchaseOrders.filter(
    (p) => p.organizationId === orgId && (!supplierScopeId || p.supplierId === supplierScopeId),
  );
  if (isSupplier) {
    const supplierSpend = pos
      .filter((p) => p.status !== 'CANCELLED')
      .reduce((acc, p) => addMoney(acc, p.totalAmount), 0);
    sendSuccess(
      req,
      res,
      {
        kpis: {
          totalSuppliers: suppliers.length,
          activeSuppliers: suppliers.filter((s) => s.status === 'ACTIVE').length,
          activePurchaseOrders: pos.filter((p) => !['RECEIVED', 'CANCELLED'].includes(p.status)).length,
          pendingGoodsReceipts: 0,
          totalInventoryValue: 0,
          lowStockCount: 0,
          openWorkOrders: 0,
          productionCompletionRatePct: 0,
          qualityRejectionRatePct: 0,
          pendingDispatches: 0,
          procurementSpend: supplierSpend,
        },
        lowStockMaterials: [],
        supplierPerformance: suppliers.map((s) => ({
          code: s.code,
          name: s.name,
          rating: s.rating,
          leadTimeDays: s.leadTimeDays,
        })),
        inventoryByMaterial: [],
        recentActivities: [],
      },
      'Supplier-scoped dashboard summary retrieved',
    );
    return;
  }

  const grns = db.goodsReceipts.filter((g) => g.organizationId === orgId);
  const balances = db.balances;
  const materials = db.materials.filter((m) => m.organizationId === orgId);
  const workOrders = db.workOrders.filter((w) => w.organizationId === orgId);
  const inspections = db.inspections.filter((i) => i.organizationId === orgId);
  const dispatches = db.dispatchOrders.filter((d) => d.organizationId === orgId);

  const totalInventoryValue = balances.reduce(
    (acc, b) => addMoney(acc, Number((b.quantityOnHand * b.unitCost).toFixed(2))),
    0,
  );
  const lowStockMaterials = materials.filter((m) => {
    const avail = balances
      .filter((b) => b.materialId === m.id)
      .reduce((acc, b) => addQty(acc, subQty(b.quantityOnHand, b.quantityReserved)), 0);
    return avail <= m.reorderPoint;
  });

  const completedWOs = workOrders.filter((w) => w.status === 'COMPLETED').length;
  const failedInspections = inspections.filter((i) => i.status === 'FAILED').length;
  const procurementSpend = pos
    .filter((p) => p.status !== 'CANCELLED')
    .reduce((acc, p) => addMoney(acc, p.totalAmount), 0);

  sendSuccess(
    req,
    res,
    {
      kpis: {
        totalSuppliers: suppliers.length,
        activeSuppliers: suppliers.filter((s) => s.status === 'ACTIVE').length,
        activePurchaseOrders: pos.filter((p) => !['RECEIVED', 'CANCELLED'].includes(p.status)).length,
        pendingGoodsReceipts: grns.filter((g) => g.status === 'DRAFT').length,
        totalInventoryValue,
        lowStockCount: lowStockMaterials.length,
        openWorkOrders: workOrders.filter((w) => !['COMPLETED', 'CANCELLED', 'FAILED'].includes(w.status)).length,
        productionCompletionRatePct:
          workOrders.length > 0 ? Number(((completedWOs / workOrders.length) * 100).toFixed(1)) : 0,
        qualityRejectionRatePct:
          inspections.length > 0 ? Number(((failedInspections / inspections.length) * 100).toFixed(1)) : 0,
        pendingDispatches: dispatches.filter((d) => ['DRAFT', 'READY'].includes(d.status)).length,
        procurementSpend,
      },
      lowStockMaterials: lowStockMaterials.map((m) => ({
        id: m.id,
        sku: m.sku,
        name: m.name,
        reorderPoint: m.reorderPoint,
        safetyStock: m.safetyStock,
      })),
      supplierPerformance: suppliers
        .filter((s) => s.status === 'ACTIVE')
        .map((s) => ({ code: s.code, name: s.name, rating: s.rating, leadTimeDays: s.leadTimeDays })),
      inventoryByMaterial: materials.map((m) => {
        const onHand = balances.filter((b) => b.materialId === m.id).reduce((a, b) => addQty(a, b.quantityOnHand), 0);
        const reserved = balances.filter((b) => b.materialId === m.id).reduce((a, b) => addQty(a, b.quantityReserved), 0);
        return {
          sku: m.sku,
          name: m.name,
          onHand,
          reserved,
          available: subQty(onHand, reserved),
          value: Number((onHand * m.standardCost).toFixed(2)),
        };
      }),
      recentActivities: db.auditLogs.slice(0, 12),
    },
    'Executive dashboard summary retrieved',
  );
});

planningRouter.post('/mrp/run', requirePermissions('planning:read', 'planning:write'), async (req, res) => {
  const demands: Array<{ productId: string; quantity: number; bomVersionId?: string }> =
    Array.isArray(req.body?.demands) && req.body.demands.length > 0
      ? req.body.demands
      : dbStore.data.workOrders
          .filter((w) => !['COMPLETED', 'CANCELLED', 'FAILED'].includes(w.status))
          .map((w) => ({ productId: w.productId, quantity: w.plannedQty, bomVersionId: w.bomVersionId }));

  const fastPayload = buildMrpSnapshotPayload(
    demands.length > 0 ? demands : [{ productId: 'prod-pump-x100', quantity: 50 }],
  );

  const remote = await callFastApi('/api/v1/mrp/calculate', {
    method: 'POST',
    body: JSON.stringify(fastPayload),
  }, req.requestId);

  if (remote) {
    sendSuccess(req, res, { source: 'fastapi-planning-service', ...(remote as object) }, 'MRP executed via FastAPI');
    return;
  }

  // Deterministic local mirror when planning-service container is offline
  const grossByMat = new Map<string, number>();
  for (const d of fastPayload.demands) {
    const bom = fastPayload.bom_definitions.find((b) =>
      d.bom_version_id ? b.bom_version_id === d.bom_version_id && b.is_approved : b.product_id === d.product_id && b.is_approved,
    );
    if (!bom) continue;
    for (const c of bom.components) {
      const reqQty = mulQty(d.quantity, mulQty(c.quantity_per_unit, 1 + c.scrap_factor));
      grossByMat.set(c.material_id, addQty(grossByMat.get(c.material_id) ?? 0, reqQty));
    }
  }

  const requirements = fastPayload.materials.map((m) => {
    const gross = grossByMat.get(m.material_id) ?? 0;
    const avail = Math.max(0, subQty(m.on_hand_qty, m.reserved_qty));
    const projected = addQty(avail, m.incoming_po_qty);
    const net = Math.max(0, subQty(addQty(gross, m.safety_stock), projected));
    return {
      material_id: m.material_id,
      sku: m.sku,
      material_name: m.name,
      uom: m.uom,
      gross_requirement: gross,
      on_hand_qty: m.on_hand_qty,
      reserved_qty: m.reserved_qty,
      available_qty: avail,
      incoming_po_qty: m.incoming_po_qty,
      safety_stock: m.safety_stock,
      reorder_point: m.reorder_point,
      net_requirement: net,
      below_reorder_point: subQty(projected, gross) <= m.reorder_point,
    };
  });

  sendSuccess(
    req,
    res,
    {
      source: 'express-deterministic-fallback',
      planning_date: new Date().toISOString().slice(0, 10),
      requirements,
      recommendations: requirements
        .filter((r) => r.net_requirement > 0 || r.below_reorder_point)
        .map((r) => ({
          material_id: r.material_id,
          sku: r.sku,
          material_name: r.material_name,
          recommended_qty: Math.max(r.net_requirement, 10),
          uom: r.uom,
        })),
    },
    'MRP calculation completed',
  );
});

planningRouter.get('/analytics/overview', requirePermissions('analytics:read'), async (req, res) => {
  const [supplierPerf, aging, prodYield, fulfillment, downtime] = await Promise.all([
    callFastApi('/api/v1/analytics/supplier-performance', undefined, req.requestId),
    callFastApi('/api/v1/analytics/inventory-aging', undefined, req.requestId),
    callFastApi('/api/v1/analytics/production-yield', undefined, req.requestId),
    callFastApi('/api/v1/analytics/order-fulfillment', undefined, req.requestId),
    callFastApi('/api/v1/analytics/downtime', undefined, req.requestId),
  ]);

  const db = dbStore.data;
  const fallback = {
    supplierPerformance:
      supplierPerf ??
      db.suppliers.map((s) => {
        const orders = db.purchaseOrders.filter((p) => p.supplierId === s.id);
        return {
          supplier_id: s.id,
          supplier_code: s.code,
          supplier_name: s.name,
          total_orders: orders.length,
          rating: s.rating,
          lead_time_days: s.leadTimeDays,
        };
      }),
    inventoryAging:
      aging ??
      db.balances.map((b) => {
        const mat = db.materials.find((m) => m.id === b.materialId);
        const lot = db.lots.find((l) => l.id === b.lotId);
        const refDate = lot?.createdAt ?? b.updatedAt;
        const days = Math.max(0, Math.floor((Date.now() - new Date(refDate).getTime()) / 86400_000));
        return {
          material_id: b.materialId,
          sku: mat?.sku ?? b.materialId,
          material_name: mat?.name ?? 'Unknown',
          lot_number: lot?.lotNumber ?? 'UNLOTTED',
          days_in_stock: days,
          aging_bucket: days <= 30 ? '0-30_DAYS' : days <= 60 ? '31-60_DAYS' : days <= 90 ? '61-90_DAYS' : '90+_DAYS',
          quantity_on_hand: b.quantityOnHand,
          valuation: Number((b.quantityOnHand * b.unitCost).toFixed(2)),
        };
      }),
    productionYield:
      prodYield ??
      db.batches.map((batch) => {
        const wo = db.workOrders.find((w) => w.id === batch.workOrderId);
        const prod = wo ? db.products.find((p) => p.id === wo.productId) : null;
        const total = batch.outputQty + batch.scrapQty;
        return {
          work_order_number: wo?.workOrderNumber ?? batch.workOrderId,
          product_name: prod?.name ?? 'Unknown',
          batch_number: batch.batchNumber,
          planned_qty: wo?.plannedQty ?? batch.outputQty,
          output_qty: batch.outputQty,
          scrap_qty: batch.scrapQty,
          yield_pct: total > 0 ? Number(((batch.outputQty / total) * 100).toFixed(2)) : 0,
        };
      }),
    orderFulfillment:
      fulfillment ?? {
        total_dispatch_orders: db.dispatchOrders.length,
        delivered_on_time: db.dispatchOrders.filter((d) => d.status === 'DELIVERED').length,
        in_transit: db.dispatchOrders.filter((d) => ['SHIPPED', 'IN_TRANSIT'].includes(d.status)).length,
        pending_or_ready: db.dispatchOrders.filter((d) => ['DRAFT', 'READY'].includes(d.status)).length,
      },
    downtime: downtime ?? db.downtimes,
  };

  sendSuccess(req, res, fallback, 'Operational analytics retrieved');
});

planningRouter.post('/capacity', requirePermissions('planning:read', 'planning:write'), async (req, res) => {
  const remote = await callFastApi(
    '/api/v1/planning/capacity',
    {
      method: 'POST',
      body: JSON.stringify(req.body),
    },
    req.requestId,
  );
  if (remote) {
    sendSuccess(req, res, { source: 'fastapi-planning-service', ...(remote as object) }, 'Capacity plan evaluated via FastAPI');
    return;
  }
  const workCenters = Array.isArray(req.body?.work_centers) ? req.body.work_centers : [];
  const workOrders = Array.isArray(req.body?.work_orders) ? req.body.work_orders : [];
  const evaluated = workCenters.map((wc: { work_center: string; available_hours: number; efficiency_factor?: number }) => {
    const availableMinutes = Number(wc.available_hours) * 60 * Number(wc.efficiency_factor ?? 0.9);
    const requiredMinutes = workOrders
      .filter((w: { work_center: string }) => w.work_center === wc.work_center)
      .reduce((s: number, w: { planned_qty: number; planned_minutes_per_unit: number }) => s + Number(w.planned_qty) * Number(w.planned_minutes_per_unit), 0);
    const utilizationPct = availableMinutes > 0 ? Number(((requiredMinutes / availableMinutes) * 100).toFixed(2)) : 999.99;
    return {
      work_center: wc.work_center,
      available_minutes: availableMinutes,
      required_minutes: requiredMinutes,
      utilization_pct: utilizationPct,
      overloaded: requiredMinutes > availableMinutes,
    };
  });
  const bottlenecks = evaluated.filter((e: { overloaded: boolean }) => e.overloaded).map((e: { work_center: string }) => e.work_center);
  sendSuccess(
    req,
    res,
    {
      source: 'express-deterministic-fallback',
      feasible: bottlenecks.length === 0,
      bottleneck_work_centers: bottlenecks,
      work_centers: evaluated,
    },
    'Capacity plan evaluated',
  );
});

planningRouter.post('/forecast', requirePermissions('planning:read', 'planning:write'), async (req, res) => {
  const remote = await callFastApi(
    '/api/v1/planning/forecast',
    {
      method: 'POST',
      body: JSON.stringify(req.body),
    },
    req.requestId,
  );
  if (remote) {
    sendSuccess(req, res, { source: 'fastapi-planning-service', ...(remote as object) }, 'Demand forecast generated via FastAPI');
    return;
  }
  const history: number[] = Array.isArray(req.body?.historical_demand) ? req.body.historical_demand.map(Number) : [80, 90, 100, 110];
  const avg = history.reduce((a, b) => a + b, 0) / Math.max(1, history.length);
  sendSuccess(
    req,
    res,
    {
      source: 'express-deterministic-fallback',
      baseline_average: avg,
      forecast: [1, 2, 3].map((p) => ({ period_index: p, forecast_qty: avg })),
    },
    'Demand forecast generated',
  );
});
