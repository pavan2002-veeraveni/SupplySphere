export type RoleName =
  | 'PROCUREMENT_OFFICER'
  | 'SUPPLIER'
  | 'WAREHOUSE_OPERATOR'
  | 'PRODUCTION_PLANNER'
  | 'QUALITY_INSPECTOR'
  | 'FINANCE_OFFICER'
  | 'ADMINISTRATOR';

export type SupplierStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
export type RequisitionStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'CONVERTED' | 'REJECTED';
export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SENT'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';
export type GoodsReceiptStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
export type InvoiceStatus = 'PENDING' | 'VERIFIED' | 'PAID' | 'DISPUTED';
export type MaterialType = 'RAW' | 'SEMI_FINISHED' | 'FINISHED' | 'PACKAGING';
export type LedgerMovementType =
  | 'RECEIPT'
  | 'ISSUE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'PRODUCTION_OUTPUT'
  | 'DISPATCH'
  | 'RETURN';
export type TransferStatus = 'DRAFT' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';
export type ReservationStatus = 'RESERVED' | 'PARTIALLY_ISSUED' | 'ISSUED' | 'RELEASED' | 'CONSUMED';
export type BomStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'ARCHIVED';
export type WorkOrderStatus =
  | 'DRAFT'
  | 'PLANNED'
  | 'MATERIAL_CHECK'
  | 'RELEASED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';
export type ProductionBatchStatus = 'IN_PROGRESS' | 'COMPLETED' | 'QUARANTINED' | 'RELEASED' | 'REJECTED';
export type InspectionType = 'INCOMING' | 'IN_PROCESS' | 'FINAL';
export type InspectionStatus = 'PENDING' | 'IN_PROGRESS' | 'PASSED' | 'FAILED';
export type QualityHoldStatus = 'ACTIVE' | 'RELEASED';
export type DispatchStatus = 'DRAFT' | 'READY' | 'SHIPPED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
export type WebhookStatus = 'RECEIVED' | 'PROCESSED' | 'FAILED' | 'RETRYING';

export interface UserRecord {
  id: string;
  organizationId: string;
  departmentId?: string | null;
  supplierId?: string | null;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  approvalLimit: number;
  isActive: boolean;
  tokenVersion: number;
  roles: RoleName[];
  permissions: string[];
  plantIds: string[];
  warehouseIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: string;
  revokedAt?: string | null;
  replacedById?: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  organizationId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string | null;
  ipAddress?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  metadata?: unknown;
  createdAt: string;
}

export interface SupplierRecord {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  category: string;
  status: SupplierStatus;
  taxId?: string | null;
  paymentTerms: string;
  leadTimeDays: number;
  rating: number;
  contacts: Array<{ id: string; name: string; email: string; phone?: string; role?: string; isPrimary: boolean }>;
  addresses: Array<{ id: string; type: string; line1: string; city: string; country: string; isPrimary: boolean }>;
  documents: Array<{ id: string; docType: string; title: string; fileUrl: string; expiresAt?: string | null }>;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRequisitionRecord {
  id: string;
  organizationId: string;
  plantId: string;
  requisitionNumber: string;
  requestedById: string;
  status: RequisitionStatus;
  neededByDate?: string | null;
  notes?: string | null;
  items: Array<{ materialId: string; quantity: number; estimatedUnitPrice: number }>;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderItemRecord {
  id: string;
  purchaseOrderId: string;
  materialId: string;
  uomId: string;
  orderedQty: number;
  receivedQty: number;
  rejectedQty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PurchaseOrderRecord {
  id: string;
  organizationId: string;
  plantId: string;
  supplierId: string;
  poNumber: string;
  status: PurchaseOrderStatus;
  currency: string;
  totalAmount: number;
  expectedDate?: string | null;
  notes?: string | null;
  createdById: string;
  approvedById?: string | null;
  approvedAt?: string | null;
  items: PurchaseOrderItemRecord[];
  statusHistory: Array<{
    id: string;
    fromStatus: PurchaseOrderStatus | null;
    toStatus: PurchaseOrderStatus;
    changedById: string;
    reason?: string | null;
    changedAt: string;
  }>;
  approvals: Array<{
    id: string;
    approverId: string;
    decision: 'APPROVED' | 'REJECTED';
    comments?: string | null;
    amountAtDecision: number;
    decidedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface GoodsReceiptItemRecord {
  id: string;
  goodsReceiptId: string;
  poItemId: string;
  materialId: string;
  binId?: string | null;
  lotNumber: string;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string | null;
}

export interface GoodsReceiptRecord {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  warehouseId: string;
  receiptNumber: string;
  status: GoodsReceiptStatus;
  receivedById: string;
  postedAt?: string | null;
  idempotencyKey?: string | null;
  notes?: string | null;
  items: GoodsReceiptItemRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInvoiceRecord {
  id: string;
  organizationId: string;
  supplierId: string;
  purchaseOrderId: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
  paidAt?: string | null;
}

export interface WarehouseRecord {
  id: string;
  organizationId: string;
  plantId: string;
  code: string;
  name: string;
  isActive: boolean;
  bins: Array<{ id: string; warehouseId: string; code: string; zone: string; isActive: boolean }>;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialRecord {
  id: string;
  organizationId: string;
  categoryId: string;
  uomId: string;
  sku: string;
  name: string;
  description?: string | null;
  type: MaterialType;
  standardCost: number;
  reorderPoint: number;
  safetyStock: number;
  leadTimeDays: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryLotRecord {
  id: string;
  materialId: string;
  lotNumber: string;
  supplierId?: string | null;
  goodsReceiptItemId?: string | null;
  productionBatchId?: string | null;
  manufacturedAt?: string | null;
  expiresAt?: string | null;
  status: string;
  createdAt: string;
}

export interface InventoryBalanceRecord {
  id: string;
  materialId: string;
  warehouseId: string;
  binId?: string | null;
  lotId?: string | null;
  quantityOnHand: number;
  quantityReserved: number;
  unitCost: number;
  updatedAt: string;
}

export interface InventoryLedgerRecord {
  id: string;
  organizationId: string;
  materialId: string;
  warehouseId: string;
  binId?: string | null;
  lotId?: string | null;
  movementType: LedgerMovementType;
  quantity: number;
  uomId: string;
  unitCost: number;
  referenceType: string;
  referenceId: string;
  reason?: string | null;
  idempotencyKey?: string | null;
  performedById: string;
  occurredAt: string;
}

export interface StockTransferRecord {
  id: string;
  organizationId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  transferNumber: string;
  status: TransferStatus;
  createdById: string;
  completedAt?: string | null;
  items: Array<{
    id: string;
    materialId: string;
    fromBinId?: string | null;
    toBinId?: string | null;
    lotId?: string | null;
    quantity: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ProductRecord {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  description?: string | null;
  uomId: string;
  materialId?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BomHeaderRecord {
  id: string;
  organizationId: string;
  productId: string;
  code: string;
  name: string;
  versions: BomVersionRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface BomVersionRecord {
  id: string;
  bomHeaderId: string;
  versionNumber: number;
  status: BomStatus;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  isActive: boolean;
  approvedById?: string | null;
  approvedAt?: string | null;
  components: Array<{
    id: string;
    materialId: string;
    uomId: string;
    quantityPerUnit: number;
    scrapFactor: number;
    isOptional: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface WorkOrderRecord {
  id: string;
  organizationId: string;
  plantId: string;
  warehouseId: string;
  workOrderNumber: string;
  productId: string;
  bomVersionId: string;
  plannedQty: number;
  producedQty: number;
  scrapQty: number;
  status: WorkOrderStatus;
  priority: number;
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  actualStart?: string | null;
  actualEnd?: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialReservationRecord {
  id: string;
  workOrderId: string;
  materialId: string;
  warehouseId: string;
  requiredQty: number;
  reservedQty: number;
  issuedQty: number;
  consumedQty: number;
  status: ReservationStatus;
  idempotencyKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialConsumptionRecord {
  id: string;
  workOrderId: string;
  productionBatchId?: string | null;
  materialReservationId?: string | null;
  materialId: string;
  warehouseId: string;
  lotId?: string | null;
  issuedQty: number;
  consumedQty: number;
  returnedQty: number;
  performedById: string;
  consumedAt: string;
}

export interface ProductionBatchRecord {
  id: string;
  organizationId: string;
  workOrderId: string;
  batchNumber: string;
  status: ProductionBatchStatus;
  outputQty: number;
  scrapQty: number;
  startedAt: string;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QualityInspectionRecord {
  id: string;
  organizationId: string;
  inspectionNumber: string;
  inspectionType: InspectionType;
  qualityPlanId?: string | null;
  goodsReceiptId?: string | null;
  productionBatchId?: string | null;
  lotId?: string | null;
  status: InspectionStatus;
  inspectorId?: string | null;
  inspectedAt?: string | null;
  notes?: string | null;
  items: Array<{ id: string; parameterName: string; expectedSpec: string; measuredValue: string; passed: boolean }>;
  defects: Array<{ id: string; defectCode: string; severity: 'MINOR' | 'MAJOR' | 'CRITICAL'; quantity: number; description: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface QualityHoldRecord {
  id: string;
  organizationId: string;
  inspectionId?: string | null;
  productionBatchId?: string | null;
  lotId?: string | null;
  reason: string;
  status: QualityHoldStatus;
  placedById: string;
  placedAt: string;
  releases: Array<{ id: string; releasedById: string; decision: string; notes?: string | null; releasedAt: string }>;
}

export interface DispatchOrderRecord {
  id: string;
  organizationId: string;
  warehouseId: string;
  dispatchNumber: string;
  customerName: string;
  destinationAddress: string;
  status: DispatchStatus;
  createdById: string;
  dispatchedAt?: string | null;
  items: Array<{
    id: string;
    productId: string;
    materialId: string;
    productionBatchId?: string | null;
    lotId?: string | null;
    quantity: number;
  }>;
  shipment?: {
    id: string;
    carrierName: string;
    trackingNumber: string;
    providerType: 'SANDBOX_MOCK';
    status: string;
    shippedAt: string;
    estimatedDelivery?: string | null;
    trackingEvents: Array<{ id: string; status: string; location: string; details?: string | null; occurredAt: string }>;
  } | null;
  deliveryConfirmation?: {
    id: string;
    receivedBy: string;
    signedAt: string;
    notes?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEventRecord {
  id: string;
  organizationId: string;
  source: string;
  eventType: string;
  externalEventId: string;
  signatureValid: boolean;
  payload: unknown;
  status: WebhookStatus;
  retryCount: number;
  lastError?: string | null;
  processedAt?: string | null;
  createdAt: string;
}

export interface IntegrationLogRecord {
  id: string;
  integrationConfigId: string;
  direction: string;
  status: string;
  requestPayload?: unknown;
  responsePayload?: unknown;
  errorMessage?: string | null;
  durationMs: number;
  createdAt: string;
}

export interface IdempotencyEntry {
  key: string;
  endpoint: string;
  actorId: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  organizationId: string;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  read: boolean;
  createdAt: string;
}

export interface StockAdjustmentRecord {
  id: string;
  organizationId: string;
  warehouseId: string;
  materialId: string;
  binId?: string | null;
  lotId?: string | null;
  adjustmentType: string;
  quantityDelta: number;
  reason: string;
  createdById: string;
  approvedById?: string | null;
  createdAt: string;
}

export interface ProductVariantRecord {
  id: string;
  productId: string;
  sku: string;
  name: string;
  attributes?: unknown;
}

export interface WorkOrderOperationRecord {
  id: string;
  workOrderId: string;
  sequence: number;
  operationName: string;
  workCenter: string;
  plannedMinutes: number;
  actualMinutes?: number | null;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
}

export interface ProductionOutputRecord {
  id: string;
  productionBatchId: string;
  materialId: string;
  warehouseId: string;
  binId?: string | null;
  lotId?: string | null;
  quantity: number;
  recordedById: string;
  recordedAt: string;
}

export interface ProductionScrapRecord {
  id: string;
  productionBatchId: string;
  materialId: string;
  quantity: number;
  reason: string;
  recordedById: string;
  recordedAt: string;
}

export interface QualityPlanRecord {
  id: string;
  organizationId: string;
  name: string;
  inspectionType: InspectionType;
  productId?: string | null;
  materialId?: string | null;
  criteria: unknown;
  isActive: boolean;
}

export interface BackgroundJobLogRecord {
  id: string;
  queueName: string;
  jobId: string;
  jobName: string;
  status: string;
  attempts: number;
  payload?: unknown;
  errorMessage?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface ImportExportJobRecord {
  id: string;
  organizationId: string;
  jobType: string;
  fileName?: string;
  format?: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  totalRows?: number;
  successRows?: number;
  failedRows?: number;
  errorReport?: unknown;
  fileUrl?: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

