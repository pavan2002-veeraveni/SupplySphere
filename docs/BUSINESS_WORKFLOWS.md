# SupplySphere — Business Workflows & State Machines

## 1. End-to-End Operational Lifecycle
`Supplier -> Purchase Order -> Goods Receipt -> Inventory Ledger -> BOM -> MRP -> Work Order -> Atomic Reservation -> Production Batch -> Quality Inspection -> Finished Goods -> Dispatch`

## 2. Purchase Order State Machine
- `DRAFT` -> `PENDING_APPROVAL` -> `APPROVED` -> `SENT` -> `PARTIALLY_RECEIVED` -> `RECEIVED` (or `CANCELLED` on rejection).
- Inactive/Suspended/Pending suppliers cannot receive new Purchase Orders.
- Post-approval edits are blocked directly to preserve procurement audit integrity.

## 3. Work Order State Machine
- `DRAFT` -> `PLANNED` -> `MATERIAL_CHECK` -> `RELEASED` -> `IN_PROGRESS` -> `COMPLETED` (with `ON_HOLD`, `CANCELLED`, `FAILED` transitions).
- Work Orders must reference an `APPROVED` BOM version.
- Releasing a Work Order atomically reserves all BOM component quantities; if any component is short, the transaction rolls back completely.
- Cancelling a Work Order releases unissued material reservations.

## 4. Quality Gate & Dispatch
- Failed inspections (`PASSED: false` or `defects.length > 0`) automatically place the Batch/Lot under an `ACTIVE` `QualityHold` and transition batch status to `QUARANTINED`.
- Dispatch creation and shipment enforce `QUALITY_HOLD_BLOCKED`: quarantined or held batches cannot be shipped until an authorized `QUALITY_INSPECTOR` records a `QualityRelease`.
