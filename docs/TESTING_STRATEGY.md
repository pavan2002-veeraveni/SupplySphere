# SupplySphere — Testing Strategy

## 1. Test Pyramids & Frameworks
- **Core Backend (`apps/api`):** Vitest + Supertest (`tests/api/critical-scenarios.test.ts` + unit/integration suites).
- **Python Planning Service (`apps/planning-service`):** Pytest + FastAPI TestClient / HTTPX (`tests/test_mrp.py`, `tests/test_planning.py`, `tests/test_analytics.py`).
- **Frontend (`apps/web`):** Vitest + React Testing Library (`tests/DataTable.test.tsx`, `tests/LoginPage.test.tsx`) + Playwright E2E spec.

## 2. Mandatory Critical Scenarios Verified
All 15 mandatory scenarios (supplier isolation, inactive supplier rejection, approval limits, GRN over-receipt & idempotency, ledger adjustments, concurrent reservation anti-over-allocation, BOM approval & cycle detection, work order availability gating, bounded material consumption, quality hold dispatch block, webhook retry recovery, unauthorized adjustment rejection, transaction rollback atomicity, and end-to-end batch genealogy) are automated in `apps/api/tests/api/critical-scenarios.test.ts`.
