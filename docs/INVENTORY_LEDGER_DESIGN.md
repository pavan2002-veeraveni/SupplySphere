# SupplySphere — Inventory Ledger & Concurrency Design

## 1. Immutable Ledger Principle
- `inventory_ledger` is strictly **append-only**. No endpoint permits `UPDATE` or `DELETE` on historical ledger records.
- Every stock mutation (`RECEIPT`, `ISSUE`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `PRODUCTION_OUTPUT`, `DISPATCH`, `RETURN`) writes an `InventoryLedger` entry inside the same ACID database transaction as the `InventoryBalance` update.

## 2. Concurrency & Anti-Over-Allocation Strategy
- Multiple Work Orders competing for the same constrained raw material (e.g., 100 motors available; Work Order A requests 70 and Work Order B requests 60) are serialized via:
  1. **Deterministic Lock Ordering:** `(materialId, warehouseId)` lock keys are sorted lexicographically to eliminate deadlocks.
  2. **Pessimistic Locking in PostgreSQL:** `SELECT ... FROM inventory_balances WHERE material_id = $1 AND warehouse_id = $2 FOR UPDATE` (`pg-transaction.ts`), mirrored by `KeyedLockManager` in hermetic mode (`store.ts`).
  3. **Available Stock Formula:** `available = quantityOnHand - quantityReserved`.
  4. **Atomic Rollback:** If any component fails availability, the entire transaction rolls back (`409 INSUFFICIENT_AVAILABLE_STOCK`) and records an audit event.
  5. **Idempotency Keys:** Goods receipt posting and reservation endpoints record `IdempotencyRecord` inside the same transaction so network retries never duplicate ledger movements.
