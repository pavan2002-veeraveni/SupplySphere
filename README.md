# SupplySphere — Enterprise Procurement, Warehouse, Manufacturing & Quality Platform

**SupplySphere** is a production-style, service-oriented Manufacturing ERP & Supply Chain Management platform enforcing the complete operational lifecycle:

> **Supplier → Purchase Order → Goods Receipt → Inventory Ledger → BOM → MRP → Work Order → Atomic Material Reservation → Production Batch → Quality Inspection → Finished Goods → Dispatch**

## Architecture

- **Frontend (`apps/web`):** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form + Zod, Recharts.
- **Core Backend (`apps/api`):** Express.js, TypeScript, Prisma ORM, PostgreSQL 16, Redis 7, BullMQ, JWT + Rotating Refresh Tokens, RBAC + Facility/Supplier Scoping, OpenAPI/Swagger.
- **Planning & Analytics Microservice (`apps/planning-service`):** Python 3.13, FastAPI, Pydantic, SQLAlchemy/Psycopg (read-only analytics + deterministic MRP, capacity, and baseline forecasting).
- **Infrastructure:** Docker Compose (dev & prod with Nginx), backup/restore scripts, and GitHub Actions CI/CD.

## Quick Start

### 1. Local Development
```bash
pnpm install
pnpm --filter @supplysphere/api test
pnpm --filter @supplysphere/web test
```

Python Planning Service:
```bash
python -m venv apps/planning-service/.venv
apps/planning-service/.venv/Scripts/pip install -r apps/planning-service/requirements.txt
apps/planning-service/.venv/Scripts/pytest apps/planning-service/tests -v
```

### 2. Containerized Stack (Docker Compose)
```bash
cp .env.example .env
docker compose up --build -d
```

## Demonstration Accounts (Development Only)
All seeded accounts share the development password `SupplySphere!2026` (rotate before any live deployment):
- `admin@supplysphere.local` (`ADMINISTRATOR`)
- `procurement@supplysphere.local` (`PROCUREMENT_OFFICER` — \$50,000 PO limit)
- `finance@supplysphere.local` (`FINANCE_OFFICER` — \$250,000 PO limit)
- `warehouse@supplysphere.local` (`WAREHOUSE_OPERATOR`)
- `planner@supplysphere.local` (`PRODUCTION_PLANNER`)
- `quality@supplysphere.local` (`QUALITY_INSPECTOR`)
- `supplier@apexmotors.local` (`SUPPLIER` — scoped to `SUP-001`)

## Documentation
See [`docs/CODEBASE.md`](docs/CODEBASE.md), [`docs/SYSTEM_DESIGN.md`](docs/SYSTEM_DESIGN.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md), and [`docs/ASSESSMENT_COMPLETION.md`](docs/ASSESSMENT_COMPLETION.md).
