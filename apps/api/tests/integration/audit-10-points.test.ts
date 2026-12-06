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
  return res.body.data.accessToken as string;
}

describe('SupplySphere 10-Point Integration Audit Regression Suite', () => {
  beforeEach(() => {
    dbStore.mode = 'memory';
    dbStore.reset();
  });

  it('7. Payment webhook & settlement idempotency: duplicate webhooks and pay retries never double-apply', async () => {
    const finToken = await loginAs('finance@supplysphere.local');

    // Direct invoice pay with Idempotency-Key
    const pay1 = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/pay')
      .set('Authorization', `Bearer ${finToken}`)
      .set('Idempotency-Key', 'pay-inv-3001-key')
      .send({});
    expect(pay1.status).toBe(200);
    expect(pay1.body.data.status).toBe('PAID');

    // Retry with same key returns idempotent result
    const pay2 = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/pay')
      .set('Authorization', `Bearer ${finToken}`)
      .set('Idempotency-Key', 'pay-inv-3001-key')
      .send({});
    expect(pay2.status).toBe(200);
    expect(pay2.body.data.paidAt).toBe(pay1.body.data.paidAt);

    // Retry with different key on already PAID invoice -> 409 conflict
    const payDup = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/pay')
      .set('Authorization', `Bearer ${finToken}`)
      .send({});
    expect(payDup.status).toBe(409);

    // Webhook PAYMENT_SETTLED idempotency
    dbStore.data.supplierInvoices[0].status = 'VERIFIED';
    const whPayload = { eventId: 'evt-pay-888', eventType: 'PAYMENT_SETTLED', invoiceId: 'inv-3001' };
    const sig = crypto
      .createHmac('sha256', env.WEBHOOK_SIGNING_SECRET)
      .update(JSON.stringify(whPayload))
      .digest('hex');

    const wh1 = await request(app)
      .post('/api/v1/integrations/webhooks/payment-gateway')
      .set('X-Webhook-Signature', sig)
      .send(whPayload);
    expect(wh1.status).toBe(202);
    expect(dbStore.data.supplierInvoices[0].status).toBe('PAID');

    const wh2 = await request(app)
      .post('/api/v1/integrations/webhooks/payment-gateway')
      .set('X-Webhook-Signature', sig)
      .send(whPayload);
    expect(wh2.status).toBe(202);
    expect(wh2.body.message).toContain('Duplicate webhook ignored');
    expect(dbStore.data.webhookEvents.filter((w) => w.externalEventId === 'evt-pay-888')).toHaveLength(1);
  });

  it('8. Refund idempotency: invoice refund succeeds once and ignores/blocks duplicate refunds', async () => {
    const finToken = await loginAs('finance@supplysphere.local');

    // Pay first
    await request(app)
      .post('/api/v1/finance/invoices/inv-3001/pay')
      .set('Authorization', `Bearer ${finToken}`)
      .send({});

    // Refund with Idempotency-Key
    const ref1 = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/refund')
      .set('Authorization', `Bearer ${finToken}`)
      .set('Idempotency-Key', 'refund-3001-key')
      .send({ reason: 'Damaged motor credit' });
    expect(ref1.status).toBe(200);
    expect(ref1.body.data.status).toBe('DISPUTED');

    // Safe retry with same Idempotency-Key
    const ref2 = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/refund')
      .set('Authorization', `Bearer ${finToken}`)
      .set('Idempotency-Key', 'refund-3001-key')
      .send({ reason: 'Damaged motor credit' });
    expect(ref2.status).toBe(200);
    expect(ref2.body.data.status).toBe('DISPUTED');

    // New refund attempt without matching key rejected (cannot refund non-PAID invoice)
    const refDup = await request(app)
      .post('/api/v1/finance/invoices/inv-3001/refund')
      .set('Authorization', `Bearer ${finToken}`)
      .send({ reason: 'Duplicate refund attempt' });
    expect(refDup.status).toBe(409);
  });

  it('9. Seller (Supplier) data isolation across invoices, POs, suppliers, and dashboard summary', async () => {
    const supToken = await loginAs('supplier@apexmotors.local');

    // Add a second supplier's invoice to verify isolation
    dbStore.data.supplierInvoices.push({
      id: 'inv-other-supplier',
      organizationId: 'org-apex-mfg',
      supplierId: 'sup-precision-steel',
      purchaseOrderId: 'po-1002',
      invoiceNumber: 'INV-OTHER-999',
      amount: 5500,
      currency: 'USD',
      status: 'PENDING',
      issuedAt: new Date().toISOString(),
      dueAt: new Date().toISOString(),
    });

    const listInv = await request(app)
      .get('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${supToken}`);
    expect(listInv.status).toBe(200);
    expect(listInv.body.data.every((i: { supplierId: string }) => i.supplierId === 'sup-apex-motors')).toBe(true);

    const otherInv = await request(app)
      .get('/api/v1/finance/invoices/inv-other-supplier')
      .set('Authorization', `Bearer ${supToken}`);
    expect(otherInv.status).toBe(403);

    const dash = await request(app)
      .get('/api/v1/planning/dashboard-summary')
      .set('Authorization', `Bearer ${supToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.totalSuppliers).toBe(1);
    expect(dash.body.data.inventoryByMaterial).toEqual([]);
    expect(dash.body.data.recentActivities).toEqual([]);
  });

  it('10. Customer dispatch order creation, shipment, tracking milestones, lookup, and delivery confirmation', async () => {
    const whToken = await loginAs('warehouse@supplysphere.local');

    const createRes = await request(app)
      .post('/api/v1/dispatch')
      .set('Authorization', `Bearer ${whToken}`)
      .send({
        warehouseId: 'wh-detroit-main',
        customerName: 'Northern Grid Turbines',
        destinationAddress: '900 Energy Park, Minneapolis, MN',
        items: [
          {
            productId: 'prod-pump-x100',
            materialId: 'mat-pump-fg',
            productionBatchId: 'batch-1001',
            lotId: 'lot-pump-fg-1',
            quantity: 3,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const dispatchId = createRes.body.data.id as string;

    const shipRes = await request(app)
      .post(`/api/v1/dispatch/${dispatchId}/ship`)
      .set('Authorization', `Bearer ${whToken}`)
      .send({ carrierName: 'FedEx Freight Sandbox' });
    expect(shipRes.status).toBe(200);
    const trackingNumber = shipRes.body.data.shipment.trackingNumber as string;

    const trkEvtRes = await request(app)
      .post(`/api/v1/dispatch/${dispatchId}/tracking-events`)
      .set('Authorization', `Bearer ${whToken}`)
      .send({ status: 'IN_TRANSIT', location: 'Chicago Hub, IL', details: 'Cleared sorting facility' });
    expect(trkEvtRes.status).toBe(201);

    const lookupRes = await request(app)
      .get(`/api/v1/dispatch/tracking/${trackingNumber}`)
      .set('Authorization', `Bearer ${whToken}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.orderStatus).toBe('IN_TRANSIT');
    expect(lookupRes.body.data.shipment.trackingEvents.length).toBeGreaterThanOrEqual(2);

    const deliverRes = await request(app)
      .post(`/api/v1/dispatch/${dispatchId}/deliver`)
      .set('Authorization', `Bearer ${whToken}`)
      .send({ receivedBy: 'K. Lindqvist', notes: 'All 3 pumps intact' });
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.data.status).toBe('DELIVERED');
    expect(deliverRes.body.data.deliveryConfirmation.receivedBy).toBe('K. Lindqvist');
  });
});
