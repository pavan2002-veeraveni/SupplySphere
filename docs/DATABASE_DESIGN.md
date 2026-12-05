# SupplySphere — Database Design Document

## 1. Design Principles

- **Database Engine:** PostgreSQL 16 managed via Prisma ORM (`apps/api/prisma/schema.prisma`).
- **Numeric Precision:**
  - Financial amounts (`unitPrice`, `totalAmount`, `taxAmount`, `unitCost`): `DECIMAL(18, 2)` or `DECIMAL(18, 4)` — **never floating-point** (`Float`).
  - Inventory & BOM quantities (`quantity`, `quantityOnHand`, `quantityReserved`, `scrapFactor`): `DECIMAL(18, 4)`.
- **Referential Integrity & Soft Deletes:** Foreign keys enforced across all domain tables; master data uses `deletedAt` / `isActive` rather than cascading deletes that would break historical traceability.
- **Immutable Ledger:** `inventory_ledger` rows are append-only (`INSERT` only). Corrections require explicit `ADJUSTMENT` or `REVERSAL` entries.
- **Concurrency Safety:** Atomic reservations lock `inventory_balances` rows in deterministic `(materialId, warehouseId)` order using `SELECT ... FOR UPDATE` inside a PostgreSQL transaction.

---

## 2. Entity Groups & Tables (56 Relational Tables)

### A. Organization and Access Management
1. `organizations` (`id`, `code`, `name`, `isActive`, timestamps)
2. `plants` (`id`, `organizationId`, `code`, `name`, `location`, `isActive`, timestamps)
3. `departments` (`id`, `plantId`, `code`, `name`, timestamps)
4. `users` (`id`, `organizationId`, `email`, `passwordHash`, `firstName`, `lastName`, `supplierId?`, `approvalLimit`, `isActive`, `tokenVersion`, timestamps)
5. `roles` (`id`, `name`, `description`, timestamps) — 7 roles: `PROCUREMENT_OFFICER`, `SUPPLIER`, `WAREHOUSE_OPERATOR`, `PRODUCTION_PLANNER`, `QUALITY_INSPECTOR`, `FINANCE_OFFICER`, `ADMINISTRATOR`
6. `permissions` (`id`, `code`, `module`, `action`, `description`)
7. `user_roles` (`id`, `userId`, `roleId`, `assignedAt`)
8. `role_permissions` (`id`, `roleId`, `permissionId`)
9. `user_plant_access` (`id`, `userId`, `plantId`)
10. `user_warehouse_access` (`id`, `userId`, `warehouseId`)
11. `refresh_tokens` (`id`, `userId`, `tokenHash`, `familyId`, `expiresAt`, `revokedAt`, `replacedById`, `createdAt`)
12. `audit_logs` (`id`, `organizationId`, `actorId`, `action`, `entityType`, `entityId`, `requestId`, `ipAddress`, `beforeData`, `afterData`, `metadata`, `createdAt`)

### B. Supplier Management
13. `suppliers` (`id`, `organizationId`, `code`, `name`, `category`, `status` [`PENDING`, `ACTIVE`, `SUSPENDED`, `INACTIVE`], `taxId`, `paymentTerms`, `leadTimeDays`, `rating`, timestamps)
14. `supplier_contacts` (`id`, `supplierId`, `name`, `email`, `phone`, `role`, `isPrimary`)
15. `supplier_addresses` (`id`, `supplierId`, `type`, `line1`, `city`, `state`, `postalCode`, `country`, `isPrimary`)
16. `supplier_documents` (`id`, `supplierId`, `docType`, `title`, `fileUrl`, `expiresAt`, `verifiedById`, `createdAt`)
17. `supplier_performance` (`id`, `supplierId`, `periodStart`, `periodEnd`, `onTimeRate`, `qualityAcceptRate`, `avgLeadTimeDays`, `score`, `calculatedAt`)

### C. Procurement Management
18. `purchase_requisitions` (`id`, `organizationId`, `plantId`, `requisitionNumber`, `requestedById`, `status`, `neededByDate`, `notes`, timestamps)
19. `purchase_orders` (`id`, `organizationId`, `plantId`, `supplierId`, `poNumber`, `status` [`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `SENT`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`], `currency`, `totalAmount`, `expectedDate`, `createdById`, `approvedById`, `approvedAt`, timestamps)
20. `purchase_order_items` (`id`, `purchaseOrderId`, `materialId`, `uomId`, `orderedQty`, `receivedQty`, `rejectedQty`, `unitPrice`, `lineTotal`)
21. `purchase_approvals` (`id`, `purchaseOrderId`, `approverId`, `decision`, `comments`, `amountAtDecision`, `decidedAt`)
22. `purchase_order_status_history` (`id`, `purchaseOrderId`, `fromStatus`, `toStatus`, `changedById`, `reason`, `changedAt`)
23. `goods_receipts` (`id`, `organizationId`, `purchaseOrderId`, `warehouseId`, `receiptNumber`, `status` [`DRAFT`, `POSTED`, `CANCELLED`], `receivedById`, `postedAt`, `idempotencyKey`, `notes`, timestamps)
24. `goods_receipt_items` (`id`, `goodsReceiptId`, `poItemId`, `materialId`, `binId`, `lotNumber`, `receivedQty`, `acceptedQty`, `rejectedQty`, `rejectionReason`)
25. `supplier_invoices` (`id`, `organizationId`, `supplierId`, `purchaseOrderId`, `invoiceNumber`, `amount`, `currency`, `status`, `issuedAt`, `dueAt`, `paidAt`)

### D. Warehouse and Inventory
26. `warehouses` (`id`, `organizationId`, `plantId`, `code`, `name`, `isActive`, timestamps)
27. `warehouse_bins` (`id`, `warehouseId`, `code`, `zone`, `isActive`)
28. `material_categories` (`id`, `organizationId`, `code`, `name`)
29. `units_of_measure` (`id`, `code`, `name`, `symbol`)
30. `unit_conversions` (`id`, `fromUomId`, `toUomId`, `factor`)
31. `materials` (`id`, `organizationId`, `categoryId`, `uomId`, `sku`, `name`, `type` [`RAW`, `SEMI_FINISHED`, `FINISHED`, `PACKAGING`], `standardCost`, `reorderPoint`, `safetyStock`, `leadTimeDays`, `isActive`, timestamps)
32. `inventory_lots` (`id`, `materialId`, `lotNumber`, `supplierId`, `goodsReceiptItemId`, `productionBatchId`, `manufacturedAt`, `expiresAt`, `status`, `createdAt`)
33. `inventory_balances` (`id`, `materialId`, `warehouseId`, `binId`, `lotId`, `quantityOnHand`, `quantityReserved`, `unitCost`, `updatedAt`) — Unique composite `(materialId, warehouseId, binId, lotId)`
34. `inventory_ledger` (`id`, `organizationId`, `materialId`, `warehouseId`, `binId`, `lotId`, `movementType` [`RECEIPT`, `ISSUE`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `PRODUCTION_OUTPUT`, `DISPATCH`, `RETURN`], `quantity`, `uomId`, `unitCost`, `referenceType`, `referenceId`, `reason`, `idempotencyKey`, `performedById`, `occurredAt`)
35. `stock_adjustments` (`id`, `organizationId`, `warehouseId`, `materialId`, `binId`, `lotId`, `adjustmentType`, `quantityDelta`, `reason`, `approvedById`, `createdById`, `createdAt`)
36. `stock_transfers` (`id`, `organizationId`, `fromWarehouseId`, `toWarehouseId`, `transferNumber`, `status`, `createdById`, `completedAt`, timestamps)
37. `stock_transfer_items` (`id`, `stockTransferId`, `materialId`, `fromBinId`, `toBinId`, `lotId`, `quantity`)
38. `inventory_reservations` (`id`, `materialId`, `warehouseId`, `binId`, `lotId`, `referenceType`, `referenceId`, `quantity`, `status`, `createdAt`)

### E. Bill of Materials (BOM)
39. `products` (`id`, `organizationId`, `sku`, `name`, `description`, `uomId`, `materialId`, `isActive`, timestamps)
40. `product_variants` (`id`, `productId`, `sku`, `name`, `attributes`)
41. `bom_headers` (`id`, `organizationId`, `productId`, `code`, `name`, timestamps)
42. `bom_versions` (`id`, `bomHeaderId`, `versionNumber`, `status` [`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `ARCHIVED`], `effectiveFrom`, `effectiveTo`, `isActive`, `approvedById`, `approvedAt`, timestamps)
43. `bom_components` (`id`, `bomVersionId`, `materialId`, `uomId`, `quantityPerUnit`, `scrapFactor`, `isOptional`)
44. `bom_approvals` (`id`, `bomVersionId`, `approverId`, `decision`, `comments`, `decidedAt`)

### F. Production
45. `work_orders` (`id`, `organizationId`, `plantId`, `warehouseId`, `workOrderNumber`, `productId`, `bomVersionId`, `plannedQty`, `producedQty`, `scrapQty`, `status` [`DRAFT`, `PLANNED`, `MATERIAL_CHECK`, `RELEASED`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED`, `CANCELLED`, `FAILED`], `priority`, `scheduledStart`, `scheduledEnd`, `actualStart`, `actualEnd`, `createdById`, timestamps)
46. `work_order_operations` (`id`, `workOrderId`, `sequence`, `operationName`, `workCenter`, `plannedMinutes`, `actualMinutes`, `status`)
47. `material_reservations` (`id`, `workOrderId`, `materialId`, `warehouseId`, `requiredQty`, `reservedQty`, `issuedQty`, `consumedQty`, `status` [`RESERVED`, `PARTIALLY_ISSUED`, `ISSUED`, `RELEASED`, `CONSUMED`], `idempotencyKey`, timestamps)
48. `material_consumptions` (`id`, `workOrderId`, `productionBatchId`, `materialReservationId`, `materialId`, `warehouseId`, `lotId`, `issuedQty`, `consumedQty`, `returnedQty`, `performedById`, `consumedAt`)
49. `production_batches` (`id`, `organizationId`, `workOrderId`, `batchNumber`, `status` [`IN_PROGRESS`, `COMPLETED`, `QUARANTINED`, `RELEASED`, `REJECTED`], `outputQty`, `scrapQty`, `startedAt`, `completedAt`, timestamps)
50. `production_outputs` (`id`, `productionBatchId`, `materialId`, `warehouseId`, `binId`, `lotId`, `quantity`, `recordedById`, `recordedAt`)
51. `production_scrap` (`id`, `productionBatchId`, `materialId`, `quantity`, `reason`, `recordedById`, `recordedAt`)
52. `production_downtime` (`id`, `workOrderId`, `plantId`, `workCenter`, `reasonCode`, `description`, `startedAt`, `endedAt`, `durationMinutes`)

### G. Quality Management
53. `quality_plans` (`id`, `organizationId`, `name`, `inspectionType` [`INCOMING`, `IN_PROCESS`, `FINAL`], `productId`, `materialId`, `criteria`, `isActive`)
54. `quality_inspections` (`id`, `organizationId`, `inspectionNumber`, `inspectionType`, `qualityPlanId`, `goodsReceiptId`, `productionBatchId`, `lotId`, `status` [`PENDING`, `IN_PROGRESS`, `PASSED`, `FAILED`], `inspectorId`, `inspectedAt`, `notes`, timestamps)
55. `quality_inspection_items` (`id`, `inspectionId`, `parameterName`, `expectedSpec`, `measuredValue`, `passed`)
56. `quality_defects` (`id`, `inspectionId`, `defectCode`, `severity` [`MINOR`, `MAJOR`, `CRITICAL`], `quantity`, `description`)
57. `quality_holds` (`id`, `organizationId`, `inspectionId`, `productionBatchId`, `lotId`, `reason`, `status` [`ACTIVE`, `RELEASED`], `placedById`, `placedAt`)
58. `quality_releases` (`id`, `qualityHoldId`, `releasedById`, `decision`, `notes`, `releasedAt`)

### H. Dispatch
59. `dispatch_orders` (`id`, `organizationId`, `warehouseId`, `dispatchNumber`, `customerName`, `destinationAddress`, `status` [`DRAFT`, `READY`, `SHIPPED`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`], `createdById`, `dispatchedAt`, timestamps)
60. `dispatch_items` (`id`, `dispatchOrderId`, `productId`, `materialId`, `productionBatchId`, `lotId`, `quantity`)
61. `shipments` (`id`, `dispatchOrderId`, `carrierName`, `trackingNumber`, `providerType` [`SANDBOX_MOCK`], `status`, `shippedAt`, `estimatedDelivery`)
62. `shipment_tracking` (`id`, `shipmentId`, `status`, `location`, `details`, `occurredAt`)
63. `delivery_confirmations` (`id`, `dispatchOrderId`, `shipmentId`, `receivedBy`, `signedAt`, `notes`)

### I. Integration and Background Processing
64. `integration_configs` (`id`, `organizationId`, `name`, `providerType`, `isMock`, `endpointUrl`, `configJson`, `isActive`, timestamps)
65. `integration_logs` (`id`, `integrationConfigId`, `direction`, `status`, `requestPayload`, `responsePayload`, `errorMessage`, `durationMs`, `createdAt`)
66. `webhook_events` (`id`, `organizationId`, `source`, `eventType`, `externalEventId`, `signatureValid`, `payload`, `status` [`RECEIVED`, `PROCESSED`, `FAILED`, `RETRYING`], `retryCount`, `lastError`, `processedAt`, `createdAt`)
67. `import_jobs` (`id`, `organizationId`, `jobType`, `fileName`, `status`, `totalRows`, `successRows`, `failedRows`, `errorReport`, `createdById`, timestamps)
68. `export_jobs` (`id`, `organizationId`, `jobType`, `format`, `status`, `fileUrl`, `createdById`, timestamps)
69. `background_job_logs` (`id`, `queueName`, `jobId`, `jobName`, `status`, `attempts`, `payload`, `errorMessage`, `createdAt`, `completedAt`)
70. `idempotency_records` (`id`, `key`, `endpoint`, `actorId`, `statusCode`, `responseBody`, `createdAt`, `expiresAt`)
