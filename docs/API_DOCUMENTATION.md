# SupplySphere — API Documentation

- **Base URL:** `/api/v1`
- **OpenAPI Spec:** `GET /api/openapi.json`
- **Interactive Swagger UI:** `GET /api/docs`
- **Postman Collection:** `postman/SupplySphere.postman_collection.json`

## Standard Response Envelope

Success:
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {},
  "meta": { "requestId": "uuid" }
}
```

Error:
```json
{
  "success": false,
  "message": "Human-readable error",
  "error": { "code": "ERROR_CODE", "details": [] },
  "meta": { "requestId": "uuid" }
}
```

## Key Endpoint Groups
- **Auth:** `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`
- **Users & RBAC:** `GET /users`, `POST /users`, `PATCH /users/:id/permissions`, `GET /users/roles`
- **Suppliers:** `GET /suppliers`, `GET /suppliers/:id`, `POST /suppliers`, `PATCH /suppliers/:id`, `POST /suppliers/:id/approve`
- **Procurement & POs:** `GET/POST /purchase-orders/requisitions`, `GET/POST /purchase-orders`, `PATCH /purchase-orders/:id`, `POST /purchase-orders/:id/submit`, `POST /purchase-orders/:id/approve`, `POST /purchase-orders/:id/send`
- **Goods Receipts:** `GET/POST /goods-receipts`, `POST /goods-receipts/:id/post` (supports `Idempotency-Key`)
- **Warehouses & Materials:** `GET/POST /warehouses`, `POST /warehouses/:id/bins`, `GET/POST /materials`, `GET /materials/units`
- **Inventory:** `GET /inventory/balances`, `GET /inventory/ledger`, `POST /inventory/adjustments`, `POST /inventory/transfers`
- **BOM:** `GET /bom/products`, `GET/POST /bom`, `POST /bom/:id/versions`, `POST /bom/:id/approve`
- **Work Orders:** `GET/POST /work-orders`, `GET /work-orders/:id`, `POST /work-orders/:id/reservations`, `POST /work-orders/:id/release`, `POST /work-orders/:id/start`, `POST /work-orders/:id/material-issues`, `POST /work-orders/:id/complete`, `POST /work-orders/:id/cancel`
- **Production & Genealogy:** `GET /production/batches`, `GET /production/batches/:id/genealogy`, `GET/POST /production/downtime`
- **Quality:** `GET/POST /quality/inspections`, `GET /quality/holds`, `POST /quality/inspections/:id/hold`, `POST /quality/inspections/:id/release`
- **Dispatch:** `GET/POST /dispatch`, `POST /dispatch/:id/ship`, `POST /dispatch/:id/deliver`
- **Planning & Analytics:** `GET /planning/dashboard-summary`, `POST /planning/mrp/run`, `GET /planning/analytics/overview`
- **Integrations:** `POST /integrations/webhooks/:source` (HMAC-SHA256), `POST /integrations/webhooks/:id/retry`, `POST /integrations/barcode/scan`, `POST /integrations/import`, `GET /integrations/export/inventory.csv`, `POST /integrations/mock/supplier-ack/:poId`, `POST /integrations/mock/shipping-quote`
- **Finance & Audit:** `GET /finance/invoices`, `POST /finance/invoices/:id/pay`, `GET /audit-logs`, `GET /notifications`
