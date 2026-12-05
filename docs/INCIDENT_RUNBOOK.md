# SupplySphere — Manufacturing Incident Runbook

This runbook documents the 6 simulated domain incidents, root causes, fixes, and automated regression tests in `apps/api/tests/integration/incident-simulations.test.ts`.

## Incident 1: Concurrent Stock Over-Allocation / Stock Mismatch
- **Symptom:** Two Work Orders (70 + 60 units) compete for 100 motors.
- **Root Cause:** Non-atomic read-then-write reservation could allow both to pass availability checks.
- **Fix & Prevention:** Deterministic lexicographical lock ordering + `SELECT ... FOR UPDATE` / `withTransaction` atomic check (`INSUFFICIENT_AVAILABLE_STOCK` 409).

## Incident 2: Failed Work Order Mid-Execution
- **Symptom:** Production run encounters critical failure; remaining reserved materials would stay locked indefinitely unless released.
- **Root Cause:** Missing reservation cleanup or rollback on failure/cancellation.
- **Fix & Prevention:** `cancelWorkOrder` releases unissued `MaterialReservation` quantities back to `InventoryBalance` atomically.

## Incident 3: Incorrect / Unapproved or Circular BOM
- **Symptom:** Planner attempts to create a circular BOM or launch a Work Order on an archived BOM version.
- **Root Cause:** Missing DFS graph cycle check or BOM approval status gate.
- **Fix & Prevention:** `detectCircularBomDependency` rejects cycles (`CIRCULAR_BOM_DEPENDENCY` 400); `workOrdersService.create` requires `status === 'APPROVED'`.

## Incident 4: Supplier Delay Impacting Material Availability
- **Symptom:** `PO-2026-1002` is overdue (`expectedDate` in the past), causing impeller/shaft shortage alerts.
- **Fix & Prevention:** MRP engine flags net requirements and reorder recommendations without auto-creating POs; dashboard surfaces low-stock watchlist.

## Incident 5: Duplicate Goods Receipt Submission
- **Symptom:** Network retry posts `GRN` twice, risking double inventory credit.
- **Fix & Prevention:** `Idempotency-Key` stored in `idempotency_records` inside the posting transaction returns the cached original response without duplicating `inventory_ledger` rows.

## Incident 6: Production Queue Backlog & Capacity Bottleneck
- **Symptom:** Scheduled work orders exceed work-center available hours.
- **Fix & Prevention:** FastAPI `POST /api/v1/planning/capacity` detects overloaded work centers (`utilization_pct > 100`, `feasible: false`) prior to shop-floor release.
