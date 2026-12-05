# SupplySphere — End-to-End Integration Audit & Test Report

**Audit Date:** 2026-12-06  
**Environment:** Windows 11 (`Node.js v24.13.0`, `Python 3.13.15`, `PostgreSQL 18.7` isolated cluster on `127.0.0.1:55432`)  
**Services Probed Live:** Next.js (`127.0.0.1:3000`), Express Core API (`127.0.0.1:4000`), FastAPI Planning Service (`127.0.0.1:8000`), PostgreSQL 18.7 (`127.0.0.1:55432`)

---

## 1. Executive Summary Matrix (10 Audit Areas)

| # | Audit Area | Status | Evidence & Notes |
|---|---|---|---|
| 1 | Frontend-to-backend connectivity | **PASS** | Live `next start` (`200 /api/health`, `200 /login`), live CORS (`Access-Control-Allow-Origin: http://localhost:3000`), and auto-refresh retry tested in `ApiClientRefresh.test.ts` |
| 2 | Backend-to-PostgreSQL connectivity | **PASS** | Express `/ready` returned `{"status":"ready","storeMode":"prisma","database":"connected"}`; `0001_init` migrated, seeded, and `postgres-persistence.test.ts` verified restart re-hydration |
| 3 | Backend-to-Redis connectivity | **NOT RUNNING LOCALLY (DEGRADED REPORTED)** | `redis-server` / `memurai` / `docker` are not installed on this Windows host; added non-crashing `checkRedisHealth()` wired to `/ready` which accurately reports `"redis":"unavailable"`. Live BullMQ/Redis connectivity requires Docker Compose or a Redis host |
| 4 | Express-to-FastAPI communication | **PASS** | Live `POST /api/v1/planning/mrp/run` returned `source: "fastapi-planning-service"` and `GET /api/v1/planning/analytics/overview` queried live PostgreSQL 18.7 via FastAPI (`8` suppliers returned) |
| 5 | Authentication and authorization | **PASS** | Verified JWT access, refresh rotation & family-wide revocation on token reuse (`TOKEN_REUSE_DETECTED`), 7 RBAC roles, plant/warehouse scoping, PO approval limits, and QC release restriction |
| 6 | Inventory reservation transactions | **PASS** | Verified atomic `70` vs `60` reservations on `100` motors (`[201, 409]`) both in-memory (`critical-scenarios.test.ts`) and against live PostgreSQL `SELECT ... FOR UPDATE` (`postgres-persistence.test.ts`) |
| 7 | Payment webhook idempotency | **PASS** | Verified HMAC-SHA256 signature verification, `externalEventId` webhook deduplication (`PAYMENT_SETTLED`), and `Idempotency-Key` + `409` double-pay prevention on `POST /finance/invoices/:id/pay` |
| 8 | Refund idempotency | **PASS** | Implemented and verified `POST /finance/invoices/:id/refund` with `Idempotency-Key` deduplication and `409` duplicate refund rejection (`audit-10-points.test.ts`) |
| 9 | Seller (Supplier) data isolation | **PASS** | Fixed `/planning/dashboard-summary` and `/finance/invoices` leakage; verified `SUPPLIER` role sees strictly own supplier, POs, and invoices and gets `403` on cross-supplier IDs |
| 10 | Customer dispatch & order tracking | **PASS** | Implemented `GET /dispatch/:id`, `POST /dispatch/:id/tracking-events`, and `GET /dispatch/tracking/:trackingNumber`; verified full `READY -> SHIPPED -> IN_TRANSIT -> DELIVERED` lifecycle + ledger deduction |

---

## 2. Issues Identified & Fixed During Audit

1. **Production Build Output Path (`apps/api/tsconfig.json`):**
   - *Finding:* `tsc -p tsconfig.json` with `"rootDir": "."` emitted `dist/src/server.js` instead of `dist/server.js`, causing `node apps/api/dist/server.js` (and `Dockerfile` / `package.json` `start`) to fail.
   - *Fix:* Added [`apps/api/tsconfig.build.json`](file:///c:/Users/chinn/Downloads/supplySphere/apps/api/tsconfig.build.json) (`"rootDir": "src"`) and updated `"build"` in [`apps/api/package.json`](file:///c:/Users/chinn/Downloads/supplySphere/apps/api/package.json).
2. **Frontend Automatic Token Refresh (`apps/web/src/lib/api/client.ts`):**
   - *Finding:* `apiRequest` returned `401` immediately when an access token expired instead of executing `POST /auth/refresh`.
   - *Fix:* Added single-flight `refreshAccessTokenOnce()` on `401` with retry and regression test [`ApiClientRefresh.test.ts`](file:///c:/Users/chinn/Downloads/supplySphere/apps/web/tests/ApiClientRefresh.test.ts).
3. **Supplier Data Isolation on Dashboard & Finance (`planning.routes.ts`, `finance.routes.ts`):**
   - *Finding:* `GET /api/v1/planning/dashboard-summary` exposed organization-wide suppliers/spend/inventory to `SUPPLIER` users, and `finance.routes.ts` lacked supplier-scoped invoice listing.
   - *Fix:* Enforced `supplierId` filtering on `/dashboard-summary` and `/finance/invoices` + `assertSupplierScope` on `/finance/invoices/:id`.
4. **Payment & Refund Idempotency Gaps (`finance.routes.ts`, `integrations.routes.ts`):**
   - *Finding:* `POST /finance/invoices/:id/pay` could be re-invoked on already-`PAID` invoices, and no idempotent refund endpoint or webhook invoice settlement handler existed.
   - *Fix:* Added `Idempotency-Key` + `409` guards on `/pay` and `/refund`, plus idempotent `PAYMENT_SETTLED` / `PAYMENT_REFUNDED` webhook side-effects.
5. **Redis Readiness Reporting (`apps/api/src/database/redis.ts`, `app.ts`):**
   - *Finding:* `/ready` did not report Redis connectivity status.
   - *Fix:* Added `checkRedisHealth()` with bounded `800ms` timeout and non-crashing error handling in `/ready`.
6. **Customer Dispatch Tracking Endpoints (`apps/api/src/modules/dispatch/dispatch.routes.ts`):**
   - *Finding:* Missing single-order lookup, tracking-number lookup, and carrier tracking milestone endpoint.
   - *Fix:* Added `GET /dispatch/:id`, `GET /dispatch/tracking/:trackingNumber`, and `POST /dispatch/:id/tracking-events`.

---

## 3. Regression & Live Integration Test Execution Results

| Suite | Command | Result |
|---|---|---|
| Live 4-Service HTTP Probe | `live_stack_probe.py` against `PostgreSQL 18.7` + `FastAPI 8000` + `Express 4000` + `Next.js 3000` | **PASS** (`LIVE_STACK_PROBE_ALL_OK`) |
| Backend API, Concurrency, Incidents & 10-Point Audit | `RUN_PG_TESTS=true pnpm --filter @supplysphere/api test` | **20/20 passed** across 4 test files |
| FastAPI MRP, Planning & Live PG Analytics | `RUN_PG_TESTS=true .\apps\planning-service\.venv\Scripts\pytest.exe apps/planning-service/tests -v` | **8/8 passed** |
| Frontend Components, Login Validation & Auth Refresh | `pnpm --filter @supplysphere/web test` | **5/5 passed** across 3 test files (exit code `0`) |
| TypeScript & Production Builds | `api` (`typecheck`, `lint`, `build`) & `web` (`typecheck`, `lint`, `next build`) | **PASS** (`0` errors; `26/26` Next.js routes compiled) |
