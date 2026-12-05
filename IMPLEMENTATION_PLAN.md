# SupplySphere — Master Implementation Plan

## Completed Foundation Phases
- **Phase 1 — Repository & Architecture:** Isolated Git repository, `docs/CODEBASE_AUDIT.md`, `SYSTEM_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `ER_DIAGRAM.md`.
- **Phase 2 — Monorepo & Infrastructure:** `pnpm` workspace (`apps/api`, `apps/web`), Python `.venv` (`apps/planning-service`), `docker-compose.yml`, `docker-compose.prod.yml`, Dockerfiles, Nginx, backup/restore scripts.
- **Phase 3 — Database Schema & Auth Foundation:** 70-model Prisma PostgreSQL schema (`prisma/schema.prisma`), SQL migration (`0001_init/migration.sql`), JWT + rotating refresh tokens with reuse detection, RBAC & facility/supplier scopes.
- **Phase 4–7 — Core Modules & FastAPI Planning:** Express API modules, FastAPI MRP/capacity/forecast/analytics service, Next.js App Router UI (17 routes), CI/CD workflow, Postman collection, and 18 `docs/` files.

---

## Next Incomplete Phases (Active Execution Roadmap)

### Phase 8 — Full PostgreSQL / Prisma Persistence & Complete Seed
- **Goal:** Ensure transactional business operations persist directly to PostgreSQL via Prisma ORM (`DATA_STORE_MODE=prisma`) with `SELECT ... FOR UPDATE` row-level locking (`lockInventoryRowsForUpdate`), not only in-memory fallback.
- **Scope:**
  1. Complete `apps/api/prisma/seed.ts` to seed all tables (POs, GRNs, Lots, Balances, Ledger, Work Orders, Consumptions, Production Batches, Quality Inspections, Quality Holds, Dispatch Orders, Downtimes, Audit Logs).
  2. Implement Prisma-backed persistence (`apps/api/src/database/prisma-persistence.ts` & service integration) so every module reads/writes PostgreSQL when `DATA_STORE_MODE=prisma`, including atomic `SELECT ... FOR UPDATE` reservations, GRN idempotency, quality holds/releases, and dispatch.
  3. Add live PostgreSQL persistence & concurrency integration tests (`apps/api/tests/integration/postgres-persistence.test.ts`).

### Phase 9 — Frontend Completeness & Clean Test Runner
- **Goal:** Add missing UI workflows and ensure all frontend tests pass with exit code `0`.
- **Scope:**
  1. Add `/finance` UI page (Supplier Invoices & Payment execution for `FINANCE_OFFICER` / `ADMINISTRATOR`) and wire it into `AppShell` navigation.
  2. Enhance `/work-orders` with Material Issue & Reservation details modal/panel, and `/production` with Downtime logging form.
  3. Fix `apps/web` Vitest DOM environment resolution so `pnpm --filter @supplysphere/web test` exits `0` without parent-directory `EPERM` errors.

### Phase 10 — Live Database, Python SQL & End-to-End Verification
- **Goal:** Verify real PostgreSQL persistence, FastAPI SQL analytics queries, Express <-> FastAPI live integration, and full build/test hygiene.
- **Scope:**
  1. Boot an isolated local PostgreSQL 18 instance, execute `prisma migrate deploy` and `prisma:seed`.
  2. Verify real PostgreSQL `SELECT ... FOR UPDATE` concurrency safety and ledger persistence across API requests.
  3. Verify FastAPI `/ready` and all 5 `/api/v1/analytics/*` SQL queries against live PostgreSQL data.
  4. Re-run all backend, frontend, and Python test suites, then update `IMPLEMENTATION_STATUS.md` and `docs/ASSESSMENT_COMPLETION.md`.
