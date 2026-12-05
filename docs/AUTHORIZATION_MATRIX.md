# SupplySphere — Authorization Matrix

## 1. Seven Industrial Roles & Permissions

| Role | Scope Constraints | Core Permissions |
|---|---|---|
| `PROCUREMENT_OFFICER` | Assigned Plants; Approval Limit `$50,000` | `suppliers:*`, `procurement:*`, `purchase_orders:*`, `materials:read`, `bom:read`, `analytics:read` |
| `SUPPLIER` | Strictly `user.supplierId` (cannot view/edit other suppliers) | `supplier_portal:read`, `supplier_portal:write`, `purchase_orders:read_own` |
| `WAREHOUSE_OPERATOR` | Assigned Warehouses (`user_warehouse_access`) | `warehouses:*`, `goods_receipts:*`, `inventory:*`, `dispatch:*`, `integrations:*` |
| `PRODUCTION_PLANNER` | Assigned Plants & Warehouses | `bom:*`, `planning:*`, `work_orders:*`, `reservations:write`, `production:*`, `analytics:read` |
| `QUALITY_INSPECTOR` | Assigned Plants & Warehouses | `quality:read`, `quality:write`, `quality:hold`, `quality:release`, `production:read` |
| `FINANCE_OFFICER` | Organization-wide; Approval Limit `$250,000` | `finance:*`, `suppliers:read`, `purchase_orders:read`, `purchase_orders:approve`, `analytics:read`, `audit:read` |
| `ADMINISTRATOR` | Full organization access | `*` (wildcard) |

## 2. Server-Side Enforcement Rules
1. Every route validates JWT signature, `isActive`, and `tokenVersion`.
2. Facility scoping (`assertPlantAccess`, `assertWarehouseAccess`) prevents cross-facility mutations.
3. Supplier isolation (`assertSupplierScope`) rejects cross-supplier access with HTTP `403`.
4. Approval limits (`APPROVAL_LIMIT_EXCEEDED`) block PO approvals exceeding `user.approvalLimit` (unless `ADMINISTRATOR`).
5. Quality release (`quality:release`) is restricted exclusively to `QUALITY_INSPECTOR` and `ADMINISTRATOR`.
