import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/create-app.js';
import { dbStore } from '../../src/database/store.js';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'SupplySphere!2026' });
  return res.body.data.accessToken as string;
}

describe('Assessment 15: Manufacturing Incident Simulations & Regression Suite', () => {
  beforeEach(() => {
    dbStore.mode = 'memory';
    dbStore.reset();
  });

  it('Incident 1 & 2: Stock mismatch / failed work order cancellation cleanly releases reservations', async () => {
    const token = await loginAs('planner@supplysphere.local');
    const releaseRes = await request(app)
      .post('/api/v1/work-orders/wo-1002/release')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(releaseRes.status).toBe(200);

    const motorReservedBefore = dbStore.data.balances.find((b) => b.materialId === 'mat-motor')!.quantityReserved;
    expect(motorReservedBefore).toBe(15);

    const cancelRes = await request(app)
      .post('/api/v1/work-orders/wo-1002/cancel')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const motorReservedAfter = dbStore.data.balances.find((b) => b.materialId === 'mat-motor')!.quantityReserved;
    expect(motorReservedAfter).toBe(0);
  });

  it('Incident 3: Incorrect / unapproved BOM rejected on Work Order creation', async () => {
    const token = await loginAs('planner@supplysphere.local');
    const bomRes = await request(app)
      .post('/api/v1/bom')
      .set('Authorization', `Bearer ${token}`)
      .send({
        productId: 'prod-pump-x100',
        code: 'BOM-DRAFT-ONLY',
        name: 'Unapproved Draft BOM',
        components: [{ materialId: 'mat-motor', uomId: 'uom-ea', quantityPerUnit: 1 }],
      });
    expect(bomRes.status).toBe(201);
    const draftVersionId = bomRes.body.data.versions[0].id;

    const woRes = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: draftVersionId,
        plannedQty: 5,
      });
    expect(woRes.status).toBe(400);
  });

  it('Incident 4: Supplier delay + low-stock material triggers MRP shortage recommendation', async () => {
    const token = await loginAs('planner@supplysphere.local');
    const mrpRes = await request(app)
      .post('/api/v1/planning/mrp/run')
      .set('Authorization', `Bearer ${token}`)
      .send({ demands: [{ productId: 'prod-pump-x100', quantity: 50 }] });
    expect(mrpRes.status).toBe(200);
    const impellerReq = (mrpRes.body.data.requirements as Array<{ sku: string; net_requirement: number; below_reorder_point: boolean }>).find(
      (r) => r.sku === 'MAT-IMP-BRZ',
    )!;
    // 50 gross + 25 safety - 22 available = 53 net shortage
    expect(impellerReq.net_requirement).toBe(53);
    expect(impellerReq.below_reorder_point).toBe(true);
  });

  it('Incident 5: Duplicate goods receipt posting without Idempotency-Key returns 409 and never double-credits', async () => {
    const whToken = await loginAs('warehouse@supplysphere.local');
    const createRes = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${whToken}`)
      .send({
        purchaseOrderId: 'po-1001',
        warehouseId: 'wh-detroit-main',
        items: [{ poItemId: 'poi-1001-1', lotNumber: 'LOT-DUP-TEST', acceptedQty: 10, rejectedQty: 0 }],
      });
    const grnId = createRes.body.data.id;

    const p1 = await request(app)
      .post(`/api/v1/goods-receipts/${grnId}/post`)
      .set('Authorization', `Bearer ${whToken}`)
      .send({});
    expect(p1.status).toBe(200);

    const p2 = await request(app)
      .post(`/api/v1/goods-receipts/${grnId}/post`)
      .set('Authorization', `Bearer ${whToken}`)
      .send({});
    expect(p2.status).toBe(409);
  });
});
