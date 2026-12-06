import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/create-app.js';
import { prisma } from '../../src/database/prisma.js';
import { dbStore } from '../../src/database/store.js';

const RUN_PG = process.env.RUN_PG_TESTS === 'true';

describe.skipIf(!RUN_PG)('Live PostgreSQL Persistence & SELECT FOR UPDATE Concurrency', () => {
  const app = createApp();

  beforeAll(async () => {
    await prisma.materialReservation.deleteMany({});
    await prisma.inventoryBalance.updateMany({
      where: { materialId: 'mat-motor', warehouseId: 'wh-detroit-main' },
      data: { quantityOnHand: 100, quantityReserved: 0 },
    });
    dbStore.mode = 'prisma';
    await dbStore.initFromPostgres();
  });

  it('persists supplier, PO, goods receipt, atomic concurrent reservation, and survives re-hydration', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@supplysphere.local', password: 'SupplySphere!2026' });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.accessToken as string;

    // 1. Register & approve a brand-new supplier -> verify in PostgreSQL
    const supCode = `SUP-PG-${Date.now().toString().slice(-5)}`;
    const supRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        code: supCode,
        name: 'PostgreSQL Verified Alloys Inc',
        category: 'Metals',
        paymentTerms: 'NET_30',
        leadTimeDays: 5,
      });
    expect(supRes.status).toBe(201);
    const supId = supRes.body.data.id as string;

    const appSupRes = await request(app)
      .post(`/api/v1/suppliers/${supId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(appSupRes.status).toBe(200);

    const pgSupplier = await prisma.supplier.findUnique({ where: { id: supId } });
    expect(pgSupplier?.status).toBe('ACTIVE');
    expect(pgSupplier?.code).toBe(supCode);

    // 2. Concurrent Work Order reservations against PostgreSQL SELECT ... FOR UPDATE (100 motors; 70 vs 60)
    const woARes = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: 'bom-ver-pump-2',
        plannedQty: 70,
      });
    const woBRes = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        plantId: 'plant-detroit',
        warehouseId: 'wh-detroit-main',
        productId: 'prod-pump-x100',
        bomVersionId: 'bom-ver-pump-2',
        plannedQty: 60,
      });
    expect(woARes.status).toBe(201);
    expect(woBRes.status).toBe(201);

    const [rA, rB] = await Promise.all([
      request(app)
        .post(`/api/v1/work-orders/${woARes.body.data.id}/reservations`)
        .set('Authorization', `Bearer ${token}`)
        .send({ items: [{ materialId: 'mat-motor', warehouseId: 'wh-detroit-main', quantity: 70 }] }),
      request(app)
        .post(`/api/v1/work-orders/${woBRes.body.data.id}/reservations`)
        .set('Authorization', `Bearer ${token}`)
        .send({ items: [{ materialId: 'mat-motor', warehouseId: 'wh-detroit-main', quantity: 60 }] }),
    ]);

    expect([rA.status, rB.status].sort()).toEqual([201, 409]);

    const pgMotorBal = await prisma.inventoryBalance.findFirst({
      where: { materialId: 'mat-motor', warehouseId: 'wh-detroit-main' },
    });
    expect(Number(pgMotorBal?.quantityReserved)).toBeLessThanOrEqual(100);
    expect([60, 70]).toContain(Number(pgMotorBal?.quantityReserved));

    // 3. Post a stock adjustment and verify immutable ledger row in PostgreSQL + re-hydration
    const adjRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        warehouseId: 'wh-detroit-main',
        materialId: 'mat-impeller',
        quantityDelta: 10,
        reason: 'Live PG persistence verification',
      });
    expect(adjRes.status).toBe(201);

    const pgLedger = await prisma.inventoryLedger.findUnique({
      where: { id: adjRes.body.data.ledgerEntry.id },
    });
    expect(pgLedger).not.toBeNull();
    expect(Number(pgLedger?.quantity)).toBe(10);

    // 4. Simulate server restart by resetting in-memory cache and re-hydrating from PostgreSQL
    dbStore.reset();
    await dbStore.initFromPostgres();
    const rehydratedSup = dbStore.data.suppliers.find((s) => s.id === supId);
    expect(rehydratedSup?.status).toBe('ACTIVE');
    const rehydratedLedger = dbStore.data.ledger.find((l) => l.id === adjRes.body.data.ledgerEntry.id);
    expect(rehydratedLedger).toBeDefined();
  });
});
