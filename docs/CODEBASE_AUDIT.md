# SupplySphere — Codebase Audit

**Audit Date:** 2026-12-05  
**Workspace:** `c:\Users\chinn\Downloads\supplySphere`  
**Auditor:** SupplySphere Engineering Team  

---

## 1. Existing Implementation Summary

An inspection of the entire workspace (`Get-ChildItem -Force -Recurse`) reveals a **greenfield repository**. No application source code, database migrations, backend services, frontend applications, tests, Dockerfiles, or CI/CD workflows currently exist in the workspace.

The only file present is:
- `.vscode/settings.json` (261 bytes) — configures editor file exclusions (`.git`, `.svn`, `.hg`, `.DS_Store`, `Thumbs.db`, `CVS`, `.ruby-lsp`, `.mdocfiles`).

Additionally, no repository-local Git repository has been initialized yet inside `c:\Users\chinn\Downloads\supplySphere` (Git walks upward to the parent home directory if run without `git init`).

---

## 2. Existing Technology Stack

### Workspace Codebase
- **Frontend:** None present
- **Core Backend:** None present
- **Python Microservice:** None present
- **Database / ORM:** None present
- **Containerization / CI/CD:** None present

### Host / Environment Runtime Capabilities Observed
- **Node.js:** `v24.13.0`
- **npm:** `11.6.2`
- **pnpm:** Installed (`C:\Users\chinn\AppData\Roaming\npm\pnpm.ps1`)
- **Python:** `3.13.15` (`pip 26.3`)
- **Git:** `2.51.0.windows.1`
- **Docker CLI:** Not present on default `PATH` (`docker` command not found during inspection); Docker Compose and Dockerfiles must still be authored and validated syntactically and structurally for containerized deployment.
- **PostgreSQL / Redis:** Not reachable on localhost (`127.0.0.1:5432`, `127.0.0.1:6379`) within the sandboxed environment; schema, migrations, unit/integration tests, and transactional concurrency tests must be verified cleanly with both PostgreSQL-compatible Prisma schemas/migrations and deterministic automated test harnesses (including isolated/mocked or in-process SQL/concurrency test suites where external DB daemons are unavailable in sandbox, plus full Postgres/Docker execution scripts for host/CI).

---

## 3. Existing Folder Structure

```text
supplySphere/
└── .vscode/
    └── settings.json
```

---

## 4. Completed Modules

- **None.** No business, infrastructure, or UI modules exist yet.

---

## 5. Partially Completed Modules

- **Workspace Editor Configuration:** `.vscode/settings.json` exists and will be preserved untouched.

---

## 6. Missing Modules

All required SupplySphere components must be designed and built from the ground up:

1. **Repository & Governance Foundation:** Isolated `.git`, `.gitignore`, `.env.example`, root `README.md`, `CODEOWNERS`, branch/release documentation.
2. **Core Backend (`apps/api/`):** Express + TypeScript + Prisma + PostgreSQL + Redis/BullMQ + Zod + Swagger/OpenAPI:
   - Auth, JWT access + rotating refresh tokens, Argon2id/bcrypt password hashing, rate limiting, RBAC + plant/warehouse/supplier scope enforcement, audit logs.
   - Module 01: Suppliers & Supplier Portal
   - Module 02: Procurement & Purchase Orders (with approval limits & history)
   - Module 03: Goods Receipts (idempotency, partial/over/rejected handling, lot creation)
   - Module 04: Warehouses & Bins (transfers, stock adjustments)
   - Module 05: Inventory Master, Balances & Immutable Inventory Ledger
   - Module 06: Products, Variants & Bill of Materials (BOM versioning, circular dependency guard, approvals)
   - Module 08 & 09: Production Planning & Work Orders (strict state machine)
   - Module 10: Atomic Material Reservations & Consumption (row-level / transactional anti-over-allocation)
   - Module 11: Production Batches & End-to-End Genealogy
   - Module 12: Quality Management (Plans, Inspections, Defects, Holds, Releases)
   - Module 13: Dispatch & Shipments (Quality-gate enforcement, tracking, delivery confirmation)
   - Module 15: Integrations (Supplier mock, Shipping sandbox, Barcode/QR, CSV/EDI-like import/export, webhooks with HMAC & retry)
3. **Python Analytics & Planning Service (`apps/planning-service/`):** FastAPI + Pydantic + SQLAlchemy/psycopg (read-only operational queries + deterministic algorithms):
   - Module 07: MRP explosion, gross-to-net requirements, safety stock, reorder recommendations, shortage reports
   - Capacity planning & baseline demand forecasting
   - Module 14: 5 analytics endpoints (supplier performance, inventory aging, production yield, order fulfillment, downtime)
4. **Enterprise Frontend (`apps/web/`):** Next.js App Router + React + TypeScript + Tailwind CSS + Shadcn-style UI + TanStack Query + React Hook Form + Zod + Recharts:
   - Auth screens, collapsible sidebar, top header, global search, notification center, breadcrumbs, role-aware navigation
   - Executive Dashboard + all 16 operational routes
5. **Infrastructure & CI/CD:** `docker-compose.yml` (dev & prod), multi-stage `Dockerfile`s, Nginx reverse proxy, backup/restore scripts, GitHub Actions CI/CD workflows.
6. **Documentation & Verification:** Complete `docs/` suite (18 documents), Postman collection, OpenAPI spec, incident simulation & regression tests, and `ASSESSMENT_COMPLETION.md`.

---

## 7. Existing Bugs and Technical Debt

- **Parent Git Repo Exposure:** Because `supplySphere/` lacks its own `.git` directory, running `git` commands inside the workspace currently resolves to the user's home directory git repo. Initializing a dedicated repo in `c:\Users\chinn\Downloads\supplySphere` resolves this immediately.
- **No Dependency Lockfiles or Monorepo Workspace Config:** Needs clean `pnpm-workspace.yaml` / root scripts so frontend, backend, and shared contracts build deterministically.

---

## 8. Database Design Gaps

No schema exists yet. The target PostgreSQL schema via Prisma must address:
- Full relational normalization across 9 domains (Organization/Access, Suppliers, Procurement, Warehouse/Inventory, BOM, Production, Quality, Dispatch, Integration/Jobs).
- Exact `Decimal(18, 4)` / `Decimal(18, 2)` precision (zero floating-point math for quantities or money).
- Immutable `inventory_ledger` paired with `inventory_balances` and `idempotency_records`.
- Pessimistic row-level locking (`SELECT ... FOR UPDATE` in deterministic lock order) and `SERIALIZABLE`/transactional guards on material reservations to eliminate race conditions and over-allocation.
- Full batch genealogy foreign keys linking `Supplier -> GoodsReceipt -> InventoryLot -> MaterialConsumption -> ProductionBatch -> QualityInspection -> DispatchItem`.

---

## 9. Security Vulnerabilities or Risks (Preventive Baseline)

Because the codebase is greenfield, all controls must be baked in from Day 1:
- Enforce server-side RBAC + resource ownership (suppliers isolated to their own `supplierId`; warehouse/plant operators scoped to assigned facilities).
- Never expose `passwordHash`, `refreshToken` hashes, internal stack traces, or integration secrets in API responses or logs.
- Use Argon2id (or bcryptjs fallback where native bindings are constrained, preferring `argon2`/`bcryptjs` cleanly tested on Windows Node 24) and hashed refresh tokens with rotation & reuse detection.
- Require `Idempotency-Key` on goods receipts, reservations, and webhooks; verify HMAC signatures on inbound webhooks.
- Validate all payloads with Zod (Express) and Pydantic (FastAPI), enforce Helmet, strict CORS, rate limiting, and internal service-to-service API key/JWT between Express and FastAPI.

---

## 10. Recommended Implementation Sequence

1. **Phase 1 — Architecture & Governance:** Initialize isolated Git repo, create `CODEBASE_AUDIT.md`, `SYSTEM_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `ER_DIAGRAM.md`, `ASSESSMENT_COMPLETION.md`.
2. **Phase 2 — Monorepo & Infrastructure Foundation:** Scaffold `apps/api`, `apps/web`, `apps/planning-service`, Docker Compose, `.env.example`, `.gitignore`, health/readiness endpoints.
3. **Phase 3 — Database, Auth, RBAC & Audit:** Full Prisma schema, migrations, realistic seed data (all 7 roles & 10 scenarios), JWT + refresh rotation, RBAC + scope middleware, audit logger.
4. **Phase 4 — Procurement & Inventory Core:** Suppliers, POs + approvals, Goods Receipts, Warehouses/Bins, Materials, Immutable Inventory Ledger, Adjustments, Transfers.
5. **Phase 5 — Manufacturing Engine:** Products, versioned BOM + cycle detection, Work Order state machine, Atomic Material Reservations & Consumption, Production Batches & Genealogy.
6. **Phase 6 — Quality & Dispatch:** Quality plans, inspections, holds/releases, finished goods dispatch gate, shipments & delivery confirmation.
7. **Phase 7 — FastAPI MRP & Integrations:** MRP explosion, reorder recommendations, capacity, 5 analytics endpoints, Supplier mock, Shipping sandbox, Barcode/QR, CSV/EDI import/export, webhook retry queue.
8. **Phase 8 — Next.js Frontend:** Complete App Router UI connected to live Express & proxied FastAPI endpoints with role-aware views, forms, charts, tables, and workflows.
9. **Phase 9 — Testing & Incident Simulation:** Comprehensive Vitest/Supertest, Pytest/HTTPX, React Testing Library/Playwright tests, plus all 15 critical scenarios & 6 incident simulations.
10. **Phase 10 — Documentation, OpenAPI/Postman & CI/CD:** Complete 18 `docs/` files, OpenAPI + Postman collection, GitHub Actions CI/CD, and evidence-backed `ASSESSMENT_COMPLETION.md`.
