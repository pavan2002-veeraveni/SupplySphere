# SupplySphere — Codebase Guide

## 1. Monorepo Project Structure

```text
supplySphere/
├── apps/
│   ├── api/                 # Express + TypeScript + Prisma + BullMQ Core Backend
│   ├── planning-service/    # FastAPI + Pydantic + SQLAlchemy MRP & Analytics Service
│   └── web/                 # Next.js 15 App Router + React 19 + Tailwind + TanStack Query UI
├── infrastructure/
│   ├── nginx/               # Reverse proxy configuration
│   └── scripts/             # Postgres init, backup, restore scripts
├── docs/                    # Architecture, database, security, workflow & assessment docs
├── postman/                 # Postman collection matching /api/v1 endpoints
├── .github/                 # CI/CD workflow & CODEOWNERS
├── docker-compose.yml       # Local/Dev multi-container stack
├── docker-compose.prod.yml  # Production override with Nginx
└── .env.example             # Environment variable template
```

## 2. Frontend Architecture (`apps/web/`)
- **Routing:** Next.js App Router split into `(auth)` (`/login`, `/forgot-password`) and `(dashboard)` (`/dashboard`, `/suppliers`, `/procurement`, `/purchase-orders`, `/goods-receipts`, `/inventory`, `/warehouses`, `/materials`, `/bom`, `/planning`, `/work-orders`, `/production`, `/quality`, `/dispatch`, `/analytics`, `/integrations`, `/audit-logs`, `/settings`).
- **State & Data Fetching:** `AppProviders` wires TanStack Query (`QueryClientProvider`), `AuthProvider` (`/auth/me`, Bearer JWT, permission helpers), and `ToastProvider`.
- **Reusable UI:** `AppShell` (collapsible sidebar, breadcrumbs, global search, notification bell), `DataTable` (sorting, filtering, pagination, loading skeletons), `StatusBadge`, `ConfirmDialog`.

## 3. Core Backend Architecture (`apps/api/`)
- **Middleware:** `helmet`, `cors`, `express-rate-limit`, `requestIdMiddleware`, `authenticationMiddleware`, `authorization.middleware` (permissions, roles, plant/warehouse/supplier scope), `validateRequest` (Zod), `errorMiddleware`.
- **Database & Concurrency:** Prisma PostgreSQL schema (`prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`) with `lockInventoryRowsForUpdate` (`SELECT ... FOR UPDATE`) and `SupplySphereStore` (`withTransaction` deterministic keyed locking + ACID rollback).
- **Modules:** `auth`, `users`, `suppliers`, `purchase-orders`, `goods-receipts`, `warehouses`, `materials`, `inventory`, `bom`, `work-orders`, `production`, `quality`, `dispatch`, `integrations`, `planning`, `finance`, `audit`, `notifications`.

## 4. Python Microservice (`apps/planning-service/`)
- **Endpoints:** `/health`, `/ready`, `/api/v1/mrp/calculate`, `/api/v1/mrp/shortages`, `/api/v1/mrp/reorder-recommendations`, `/api/v1/planning/capacity`, `/api/v1/planning/forecast`, and 5 `/api/v1/analytics/*` reports.
- **Security:** Requires `X-Internal-Service-Key` matching `INTERNAL_SERVICE_SECRET`.
- **Arithmetic:** Uses Python `Decimal` exclusively (no floating-point drift).

## 5. Development, Testing & Build Commands
```bash
# Install dependencies
pnpm install
python -m venv apps/planning-service/.venv
apps/planning-service/.venv/Scripts/pip install -r apps/planning-service/requirements.txt

# Typecheck, lint, build
pnpm typecheck
pnpm lint
pnpm build

# Run all test suites
pnpm test:api
pnpm test:web
apps/planning-service/.venv/Scripts/pytest apps/planning-service/tests -v

# Start via Docker Compose
docker compose up --build -d
```
