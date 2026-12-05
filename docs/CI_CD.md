# SupplySphere — CI/CD & Git Governance

## 1. Branch & Ownership Governance
- Protected `main` branch requiring passing CI checks and `.github/CODEOWNERS` review for database migrations, inventory ledger, work-order concurrency, and authentication modules.
- Semantic release tags (`v1.0.0`, etc.) mark verified releases.

## 2. Pipeline Stages (`.github/workflows/ci-cd.yml`)
1. Checkout & pnpm dependency installation
2. ESLint + TypeScript strict compilation (`apps/api`, `apps/web`)
3. Express API & concurrency Vitest suite (`pnpm test:api`)
4. Next.js Vitest suite & production build (`pnpm test:web`, `next build`)
5. Python FastAPI Pytest suite (`pytest apps/planning-service/tests -v`)
6. Ephemeral PostgreSQL 16 migration validation (`prisma migrate deploy` + `prisma:seed`) & `pnpm audit`
7. Multi-service `docker compose build`
8. Staging deployment on `main`
9. Manual approval-gated Production release (`environment: production`)
