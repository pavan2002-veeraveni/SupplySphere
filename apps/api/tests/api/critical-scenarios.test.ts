import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/create-app.js';
import { env } from '../../src/config/env.js';
import { dbStore } from '../../src/database/store.js';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'SupplySphere!2026' });
  expect(res.status).toBe(200);
  return res.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; roles: string[] };
  };
}

describe('SupplySphere Mandatory Critical Test Scenarios (1-15)', () => {
  beforeEach(() => {
    dbStore.mode = 'memory';
    dbStore.reset();
  });

  it('Scenario 1: Supplier cannot access another supplier private records', async () => {
    const supAuth = await loginAs('supplier@apexmotors.local');

    // Allowed own supplier record
    const ownRes = await request(app)
      .get('/api/v1/suppliers/sup-apex-motors')
      .set('Authorization', `Bearer ${supAuth.accessToken}`);
    expect(ownRes.status).toBe(200);

    // Forbidden other supplier record
    const otherRes = await request(app)
      .get('/api/v1/suppliers/sup-precision-steel')
      .set('Authorization', `Bearer ${supAuth.accessToken}`);
    expect(otherRes.status).toBe(403);

    // Forbidden other supplier PO
    const otherPoRes = await request(app)
      .get('/api/v1/purchase-orders/po-1002')
      .set('Authorization', `Bearer ${supAuth.accessToken}`);
    expect(otherPoRes.status).toBe(403);
  });

  it('Scenario 2: Inactive suppliers cannot receive new purchase orders', async () => {
    const procAuth = await loginAs('procurement@supplysphere.local');
    const res = await request(app)
      .post('/api/v1/purchase-orders')
      .set('Authorization', `Bearer ${procAuth.accessToken}`)
      .send({
        plantId: 'plant-detroit',
        supplierId: 'sup-legacy-inactive',
        items: [{ materialId: 'mat-motor', uomId: 'uom-ea', orderedQty: 10, unitPrice: 140 }],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });

  it('Scenario 2b: PO approval limits enforced server-side', async () => {
    const procAuth = await loginAs('procurement@supplysphere.local');
    // PO-1003 is $66,000, exceeding Procurement Officer's $50,000 approval limit
    const res = await request(app)
      .post('/api/v1/purchase-orders/po-1003/approve')
      .set('Authorization', `Bearer ${procAuth.accessToken}`)
      .send({ decision: 'APPROVED' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('APPROVAL_LIMIT_EXCEEDED');

    // Finance officer has $250,000 limit and succeeds
    const finAuth = await loginAs('finance@supplysphere.local');
    const okRes = await request(app)
      .post('/api/v1/purchase-orders/po-1003/approve')
      .set('Authorization', `Bearer ${finAuth.accessToken}`)
      .send({ decision: 'APPROVED', comments: 'Approved by Finance' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.status).toBe('APPROVED');
  });

  it('Scenario 3 & 4: Goods receipt prevents over-receipt and duplicate receipt posting via idempotency', async () => {
    const whAuth = await loginAs('warehouse@supplysphere.local');

    // PO-1001 ordered 100, already received 60 -> only 40 remaining. Attempting 50 must fail.
    const overRes = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        purchaseOrderId: 'po-1001',
        warehouseId: 'wh-detroit-main',
        items: [{ poItemId: 'poi-1001-1', lotNumber: 'LOT-OVER', acceptedQty: 50, rejectedQty: 0 }],
      });
    expect(overRes.status).toBe(400);

    // Valid receipt for remaining 40
    const createRes = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        purchaseOrderId: 'po-1001',
        warehouseId: 'wh-detroit-main',
        items: [{ poItemId: 'poi-1001-1', lotNumber: 'LOT-MTR-FINAL', acceptedQty: 40, rejectedQty: 0 }],
      });
    expect(createRes.status).toBe(201);
    const grnId = createRes.body.data.id;

    // Post twice with same Idempotency-Key -> stock increases only once (+40: 100 -> 140)
    const idempKey = 'grn-post-key-001';
    const post1 = await request(app)
      .post(`/api/v1/goods-receipts/${grnId}/post`)
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .set('Idempotency-Key', idempKey)
      .send({});
    expect(post1.status).toBe(200);

    const post2 = await request(app)
      .post(`/api/v1/goods-receipts/${grnId}/post`)
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .set('Idempotency-Key', idempKey)
      .send({});
    expect(post2.status).toBe(200);

    const balRes = await request(app)
      .get('/api/v1/inventory/balances?materialId=mat-motor')
      .set('Authorization', `Bearer ${whAuth.accessToken}`);
    const totalMotorOnHand = (balRes.body.data as Array<{ quantityOnHand: number }>).reduce(
      (s, b) => s + b.quantityOnHand,
      0,
    );
    expect(totalMotorOnHand).toBe(140);
  });

  it('Scenario 5 & 13: Stock adjustment creates auditable ledger transaction & unauthorized adjustments rejected', async () => {
    const plannerAuth = await loginAs('planner@supplysphere.local');
    const unauthRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        warehouseId: 'wh-detroit-main',
        materialId: 'mat-motor',
        quantityDelta: 5,
        reason: 'Unauthorized test',
      });
    expect(unauthRes.status).toBe(403);

    const whAuth = await loginAs('warehouse@supplysphere.local');
    const okRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        warehouseId: 'wh-detroit-main',
        materialId: 'mat-motor',
        quantityDelta: 15,
        reason: 'Annual cycle count variance',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.ledgerEntry.movementType).toBe('ADJUSTMENT_IN');
    expect(okRes.body.data.ledgerEntry.quantity).toBe(15);
  });

  it('Scenario 6 (CAPSTONE): Concurrent reservations cannot over-allocate inventory (100 available; 70 vs 60)', async () => {
    const plannerAuth = await loginAs('planner@supplysphere.local');

    // Create Work Order A (70 units) and Work Order B (60 units)
    // Available mat-motor stock = 100
    const woARes = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: 'bom-ver-pump-2',
        plannedQty: 70,
      });
    const woBRes = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: 'bom-ver-pump-2',
        plannedQty: 60,
      });
    expect(woARes.status).toBe(201);
    expect(woBRes.status).toBe(201);

    const woAId = woARes.body.data.id;
    const woBId = woBRes.body.data.id;

    // Fire concurrent motor reservation requests simultaneously
    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/v1/work-orders/${woAId}/reservations`)
        .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
        .send({
          items: [{ materialId: 'mat-motor', warehouseId: 'wh-detroit-main', quantity: 70 }],
        }),
      request(app)
        .post(`/api/v1/work-orders/${woBId}/reservations`)
        .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
        .send({
          items: [{ materialId: 'mat-motor', warehouseId: 'wh-detroit-main', quantity: 60 }],
        }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const whAuth = await loginAs('warehouse@supplysphere.local');
    const balRes = await request(app)
      .get('/api/v1/inventory/balances?materialId=mat-motor')
      .set('Authorization', `Bearer ${whAuth.accessToken}`);
    const motorBal = balRes.body.data[0];
    // Never reserves 130; reserved stays strictly <= 100
    expect(motorBal.quantityReserved).toBeLessThanOrEqual(100);
    expect([60, 70]).toContain(motorBal.quantityReserved);
  });

  it('Scenario 7 & 8: Circular BOM dependencies rejected & work orders require approved BOM version', async () => {
    const plannerAuth = await loginAs('planner@supplysphere.local');

    // Attempt circular BOM referencing prod-pump-x100's own material mat-pump-fg
    const circRes = await request(app)
      .post('/api/v1/bom')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        productId: 'prod-pump-x100',
        code: 'BOM-CIRCULAR',
        name: 'Circular BOM Test',
        components: [{ materialId: 'mat-pump-fg', uomId: 'uom-ea', quantityPerUnit: 1 }],
      });
    expect(circRes.status).toBe(400);
    expect(circRes.body.error.code).toBe('CIRCULAR_BOM_DEPENDENCY');

    // Attempt work order with archived/unapproved BOM version bom-ver-pump-1
    const woBadBom = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: 'bom-ver-pump-1',
        plannedQty: 5,
      });
    expect(woBadBom.status).toBe(400);
  });

  it('Scenario 9 & 10 & 14: Work order cannot release without stock; material consumption bounded; failed tx leaves zero partial updates', async () => {
    const plannerAuth = await loginAs('planner@supplysphere.local');

    // WO-1003 wants 30 pumps, but only 22 impellers exist -> release fails and leaves 0 partial reservations
    const failRelease = await request(app)
      .post('/api/v1/work-orders/wo-1003/release')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({});
    expect(failRelease.status).toBe(409);
    expect(failRelease.body.error.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');

    // Verify rollback: motor balance must still have 0 reserved
    const motorBal = dbStore.data.balances.find((b) => b.materialId === 'mat-motor')!;
    expect(motorBal.quantityReserved).toBe(0);

    // WO-1002 wants 15 pumps (all components available) -> release, start, attempt over-issue (fails), valid issue
    const okRelease = await request(app)
      .post('/api/v1/work-orders/wo-1002/release')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({});
    expect(okRelease.status).toBe(200);
    expect(okRelease.body.data.status).toBe('RELEASED');

    const startRes = await request(app)
      .post('/api/v1/work-orders/wo-1002/start')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({});
    expect(startRes.status).toBe(200);

    // Attempting to issue 50 motors (only 15 reserved) must be rejected
    const overIssue = await request(app)
      .post('/api/v1/work-orders/wo-1002/material-issues')
      .set('Authorization', `Bearer ${plannerAuth.accessToken}`)
      .send({
        items: [{ materialId: 'mat-motor', warehouseId: 'wh-detroit-main', quantity: 50 }],
      });
    expect(overIssue.status).toBe(400);
  });

  it('Scenario 11 & 15: Quality-held batches cannot be dispatched & end-to-end batch genealogy traces full chain', async () => {
    const whAuth = await loginAs('warehouse@supplysphere.local');
    const qualityAuth = await loginAs('quality@supplysphere.local');

    // Attempt to dispatch quarantined batch-1002 -> blocked by quality gate
    const blockedDispatch = await request(app)
      .post('/api/v1/dispatch')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        warehouseId: 'wh-detroit-main',
        customerName: 'Test Customer',
        destinationAddress: '100 Industrial Way, Chicago, IL',
        items: [
          {
            productId: 'prod-pump-x100',
            materialId: 'mat-pump-fg',
            productionBatchId: 'batch-1002',
            lotId: 'lot-pump-fg-hold',
            quantity: 2,
          },
        ],
      });
    expect(blockedDispatch.status).toBe(409);
    expect(blockedDispatch.body.error.code).toBe('QUALITY_HOLD_BLOCKED');

    // Warehouse operator cannot release quality hold (RBAC check)
    const unauthRelease = await request(app)
      .post('/api/v1/quality/inspections/qi-1002/release')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({ decision: 'RELEASED' });
    expect(unauthRelease.status).toBe(403);

    // Quality inspector releases hold
    const okRelease = await request(app)
      .post('/api/v1/quality/inspections/qi-1002/release')
      .set('Authorization', `Bearer ${qualityAuth.accessToken}`)
      .send({ decision: 'REWORK_PASSED', notes: 'Bearing replaced and re-tested' });
    expect(okRelease.status).toBe(200);

    // End-to-end genealogy check on batch-1001
    const genRes = await request(app)
      .get('/api/v1/production/batches/batch-1001/genealogy')
      .set('Authorization', `Bearer ${qualityAuth.accessToken}`);
    expect(genRes.status).toBe(200);
    expect(genRes.body.data.rawMaterialTrace[0].supplier.code).toBe('SUP-001');
    expect(genRes.body.data.rawMaterialTrace[0].goodsReceipt.receiptNumber).toBe('GRN-2026-2001');
    expect(genRes.body.data.dispatches[0].dispatchNumber).toBe('DSP-2026-001');
  });

  it('Scenario 12: Failed webhook events are captured and recovered safely', async () => {
    const payload = {
      eventId: 'ext-evt-9901',
      eventType: 'CARRIER_DELAY_ALERT',
      simulateTransientFailure: true,
    };
    const sig = crypto
      .createHmac('sha256', env.WEBHOOK_SIGNING_SECRET)
      .update(JSON.stringify(payload))
      .digest('hex');

    const ingestRes = await request(app)
      .post('/api/v1/integrations/webhooks/shipping-sandbox')
      .set('X-Webhook-Signature', sig)
      .send(payload);
    expect(ingestRes.status).toBe(202);
    expect(ingestRes.body.data.status).toBe('FAILED');

    const whAuth = await loginAs('warehouse@supplysphere.local');
    const retryRes = await request(app)
      .post(`/api/v1/integrations/webhooks/${ingestRes.body.data.id}/retry`)
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({});
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe('PROCESSED');
    expect(retryRes.body.data.retryCount).toBe(1);
  });

  it('Auth security: Refresh token rotation and reuse detection revokes token family', async () => {
    const auth = await loginAs('admin@supplysphere.local');

    // First rotation succeeds
    const rot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: auth.refreshToken });
    expect(rot1.status).toBe(200);
    expect(rot1.body.data.refreshToken).not.toBe(auth.refreshToken);

    // Replaying already-rotated old token triggers TOKEN_REUSE_DETECTED
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: auth.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // Even the newer token in the same family is now revoked
    const revokedNew = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rot1.body.data.refreshToken });
    expect(revokedNew.status).toBe(401);
  });

  it('Password reset workflow, material return to ledger, X12 EDI 850 import, capacity & Prometheus metrics', async () => {
    // 1. Password reset request -> confirm -> login with new password
    const resetReq = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'planner@supplysphere.local' });
    expect(resetReq.status).toBe(200);
    const devToken = resetReq.body.data.devResetToken as string;

    const resetConfirm = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({
        email: 'planner@supplysphere.local',
        resetToken: devToken,
        newPassword: 'NewPlannerPassword!2026',
      });
    expect(resetConfirm.status).toBe(200);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'planner@supplysphere.local', password: 'NewPlannerPassword!2026' });
    expect(newLogin.status).toBe(200);
    const plannerToken = newLogin.body.data.accessToken as string;

    // 2. Material return from work order back to inventory ledger
    const whAuth = await loginAs('warehouse@supplysphere.local');
    const retRes = await request(app)
      .post('/api/v1/work-orders/wo-1001/material-returns')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        materialId: 'mat-motor',
        warehouseId: 'wh-detroit-main',
        quantity: 2,
        reason: 'Unused motors returned after assembly completion',
      });
    expect(retRes.status).toBe(201);
    expect(retRes.body.data.ledgerEntry.movementType).toBe('RETURN');

    // 3. X12 EDI 850 import parsing
    const ediRes = await request(app)
      .post('/api/v1/integrations/import')
      .set('Authorization', `Bearer ${whAuth.accessToken}`)
      .send({
        jobType: 'EDI_850_PO',
        fileName: 'po850.edi',
        content: 'ISA*00*          *00*          ~ST*850*0001~PO1*1*25*EA*145.00**VP*MAT-MOTOR-5HP~SE*4*0001',
      });
    expect(ediRes.status).toBe(200);
    expect(ediRes.body.data.format).toBe('X12_EDI_850');
    expect(ediRes.body.data.successRows).toBe(1);

    // 4. Capacity queue check & Prometheus /metrics
    const capRes = await request(app)
      .post('/api/v1/planning/capacity')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        work_centers: [{ work_center: 'ASSEMBLY-LINE-1', available_hours: 8, efficiency_factor: 1.0 }],
        work_orders: [{ work_order_id: 'WO-1', work_center: 'ASSEMBLY-LINE-1', planned_qty: 20, planned_minutes_per_unit: 30 }],
      });
    expect(capRes.status).toBe(200);
    expect(capRes.body.data.feasible).toBe(false);

    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('supplysphere_http_requests_total');
  });
});
