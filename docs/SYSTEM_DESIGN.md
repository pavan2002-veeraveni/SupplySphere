# SupplySphere — System Design Document

## 1. System Overview

**SupplySphere** is an enterprise-grade Manufacturing Resource Planning (MRP), Procurement, Warehouse, Production Execution, Quality Management, and Dispatch platform designed as a modular service-oriented monorepo.

It enforces the complete end-to-end manufacturing operational lifecycle:

`Supplier -> Purchase Order -> Goods Receipt -> Inventory Ledger -> BOM -> Material Planning (MRP) -> Work Order -> Atomic Material Reservation -> Production Batch -> Quality Inspection -> Finished Goods -> Dispatch`

---

## 2. Architecture Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Monorepo Structure | `apps/web`, `apps/api`, `apps/planning-service` | Clear ownership boundaries between UI, transactional core, and analytical Python service |
| Transactional Ownership | Express + Prisma + PostgreSQL | Single authoritative writer for financial, inventory, production, and quality state |
| Analytical & MRP Engine | FastAPI + Pydantic + Python 3 | Clean separation for BOM explosion, reorder math, capacity calculations, and operational analytics |
| Inventory Integrity | Immutable `inventory_ledger` + `inventory_balances` | Full auditability; no silent balance edits; adjustments/reversals create explicit ledger rows |
| Concurrency Control | PostgreSQL `SELECT ... FOR UPDATE` + deterministic lock order + idempotency | Prevents over-allocation when multiple Work Orders compete for constrained materials |
| Async & Reliability | Redis + BullMQ | Reliable background webhook processing, CSV/EDI imports, email/notification jobs, and retries |
| Auth & Scope Control | JWT (15m) + Rotating Refresh Tokens + RBAC + Facility/Supplier Scope | Defense-in-depth authorization beyond role names (plant, warehouse, supplier, approval limits) |

---

## 3. Component Responsibilities & Service Boundaries

1. **Frontend (`apps/web` — Next.js App Router, TypeScript, Tailwind, TanStack Query, RHF+Zod, Recharts):**
   - Renders role-aware navigation, executive dashboards, operational data tables, validated workflow forms, and confirmation dialogs.
   - Communicates exclusively with `apps/api` over `/api/v1/*` REST endpoints using Bearer JWT + HttpOnly refresh cookie/rotation flow.
   - Never connects directly to PostgreSQL, Redis, or FastAPI.

2. **Core Backend (`apps/api` — Express, TypeScript, Prisma, Zod, BullMQ):**
   - Owns authentication, RBAC, scope validation, audit logging, and all transactional business workflows.
   - Proxies MRP, capacity planning, and analytics queries to `apps/planning-service` with an `X-Internal-Service-Key` header and request correlation ID (`X-Request-Id`).
   - Enqueues asynchronous jobs (imports, exports, webhook delivery retries, periodic alerts) onto BullMQ queues backed by Redis.

3. **Planning & Analytics Microservice (`apps/planning-service` — FastAPI, Pydantic, SQLAlchemy/Psycopg):**
   - Reads operational tables (`materials`, `inventory_balances`, `material_reservations`, `bom_headers`, `bom_versions`, `bom_components`, `work_orders`, `purchase_orders`, `goods_receipts`, `production_batches`, `production_downtime`, `dispatch_orders`) via a read-only database connection where applicable, or accepts validated API inputs from Express.
   - Executes deterministic, explainable MRP explosion, unit conversions, safety stock / reorder point recommendations, capacity checks, and 5 operational analytics reports.
   - Never mutates authoritative transactional tables (`inventory_balances`, `inventory_ledger`, `work_orders`, `purchase_orders`).

4. **PostgreSQL & Redis:**
   - PostgreSQL persists all domain records, ledger movements, and audit logs.
   - Redis powers BullMQ job queues, rate-limit / token-revocation / response cache acceleration.

---

## 4. API Communication & Security Flow

- Every HTTP request gets a unique `X-Request-Id` via `request-id.middleware.ts`.
- Standard envelope:
  - Success: `{ "success": true, "message": "...", "data": ..., "meta": { "requestId": "..." } }`
  - Error: `{ "success": false, "message": "...", "error": { "code": "...", "details": [...] }, "meta": { "requestId": "..." } }`
- Express authenticates users via `Authorization: Bearer <accessToken>`, verifies `auth` token version/session state, checks module permission + plant/warehouse/supplier scope, executes the business service inside `prisma.$transaction(...)` when mutating state, and writes an immutable `audit_logs` record.
- Express calls `apps/planning-service` on internal Docker/private network with `X-Internal-Service-Key` and `X-Request-Id`. FastAPI rejects requests lacking a valid service key (except `/health` and `/ready`).

---

## 5. Concurrency & Failure Handling

- **Material Reservation Contention:** When reserving materials for Work Order $A$ and Work Order $B$ concurrently:
  1. Sort requested `(materialId, warehouseId)` pairs lexicographically to guarantee identical lock acquisition order across all transactions (preventing deadlocks).
  2. Within `prisma.$transaction`, execute `SELECT id, quantity_on_hand, quantity_reserved FROM inventory_balances WHERE material_id = $1 AND warehouse_id = $2 FOR UPDATE`.
  3. Compute `available = quantity_on_hand - quantity_reserved`.
  4. Verify `available >= requestedQty` (or enforce partial allocation policy if configured). Reject with `409 CONFLICT` (`INSUFFICIENT_AVAILABLE_STOCK`) if insufficient.
  5. Atomically insert `material_reservations`, `inventory_reservations`, increment `inventory_balances.quantity_reserved`, and log audit entry.
- **Idempotency:** Critical endpoints (`POST /goods-receipts/:id/post`, `POST /work-orders/:id/reservations`, webhook ingestion) check `idempotency_records` inside the database transaction so retries return the original outcome without duplicate stock movements.
- **Deadlock / Serialization Retry:** Transient PostgreSQL serialization/deadlock errors (`40001` / `40P01`) are retried up to 3 times with jittered backoff before returning `409`.
- **External Integrations:** Marked explicitly as mocks/sandboxes (`SUPPLIER_MOCK`, `SHIPPING_SANDBOX`); protected with timeouts (5s), HMAC-SHA256 webhook verification, and BullMQ exponential backoff retries + dead-letter logging in `webhook_events` / `integration_logs`.
