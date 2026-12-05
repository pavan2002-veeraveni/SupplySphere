const envelopeSuccess = (desc: string) => ({
  '200': {
    description: desc,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiSuccessEnvelope' } } },
  },
});

const jsonBody = (schemaRef: string) => ({
  required: true,
  content: { 'application/json': { schema: { $ref: schemaRef } } },
});

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'SupplySphere Enterprise Manufacturing ERP API',
    version: '1.0.0',
    description:
      'REST API for Procurement, Goods Receipts, Immutable Inventory Ledger, BOM Versioning, Work Orders, Atomic Material Reservations, Quality Holds/Releases, Dispatch, Finance, and Integrations.',
  },
  servers: [{ url: '/api/v1', description: 'API v1 Base' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      ApiSuccessEnvelope: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: { type: 'object' },
          meta: {
            type: 'object',
            properties: { requestId: { type: 'string' } },
          },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8 } },
      },
      SupplierCreateRequest: {
        type: 'object',
        required: ['code', 'name', 'category'],
        properties: {
          code: { type: 'string' },
          name: { type: 'string' },
          category: { type: 'string' },
          paymentTerms: { type: 'string' },
          leadTimeDays: { type: 'integer' },
        },
      },
      PurchaseOrderCreateRequest: {
        type: 'object',
        required: ['plantId', 'supplierId', 'items'],
        properties: {
          plantId: { type: 'string' },
          supplierId: { type: 'string' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                materialId: { type: 'string' },
                uomId: { type: 'string' },
                orderedQty: { type: 'number' },
                unitPrice: { type: 'number' },
              },
            },
          },
        },
      },
      WorkOrderCreateRequest: {
        type: 'object',
        required: ['plantId', 'warehouseId', 'productId', 'bomVersionId', 'plannedQty'],
        properties: {
          plantId: { type: 'string' },
          warehouseId: { type: 'string' },
          productId: { type: 'string' },
          bomVersionId: { type: 'string' },
          plannedQty: { type: 'number' },
        },
      },
      DispatchCreateRequest: {
        type: 'object',
        required: ['warehouseId', 'customerName', 'destinationAddress', 'items'],
        properties: {
          warehouseId: { type: 'string' },
          customerName: { type: 'string' },
          destinationAddress: { type: 'string' },
          items: { type: 'array', items: { type: 'object' } },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': {
      post: { tags: ['Auth'], summary: 'Authenticate user and issue JWT + refresh token', requestBody: jsonBody('#/components/schemas/LoginRequest'), responses: envelopeSuccess('Authenticated') },
    },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate refresh token with reuse detection', responses: envelopeSuccess('Refreshed') } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke session tokens', responses: envelopeSuccess('Logged out') } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Get authenticated user profile & scopes', responses: envelopeSuccess('Profile') } },
    '/auth/password-reset/request': { post: { tags: ['Auth'], summary: 'Request password reset token', responses: envelopeSuccess('Requested') } },
    '/auth/password-reset/confirm': { post: { tags: ['Auth'], summary: 'Confirm password reset with token', responses: envelopeSuccess('Reset') } },
    '/suppliers': {
      get: { tags: ['Suppliers'], summary: 'List suppliers (supplier-scoped for SUPPLIER role)', responses: envelopeSuccess('Supplier list') },
      post: { tags: ['Suppliers'], summary: 'Register new supplier', requestBody: jsonBody('#/components/schemas/SupplierCreateRequest'), responses: envelopeSuccess('Created') },
    },
    '/suppliers/{id}/approve': { post: { tags: ['Suppliers'], summary: 'Approve supplier to ACTIVE', responses: envelopeSuccess('Approved') } },
    '/purchase-orders': {
      get: { tags: ['Procurement'], summary: 'List purchase orders', responses: envelopeSuccess('PO list') },
      post: { tags: ['Procurement'], summary: 'Create purchase order (active suppliers only)', requestBody: jsonBody('#/components/schemas/PurchaseOrderCreateRequest'), responses: envelopeSuccess('Created') },
    },
    '/purchase-orders/{id}/approve': { post: { tags: ['Procurement'], summary: 'Approve/reject PO enforcing approval limits', responses: envelopeSuccess('Approved') } },
    '/goods-receipts': {
      get: { tags: ['Goods Receipts'], summary: 'List goods receipts', responses: envelopeSuccess('GRN list') },
      post: { tags: ['Goods Receipts'], summary: 'Create goods receipt matched to PO', responses: envelopeSuccess('Created') },
    },
    '/goods-receipts/{id}/post': { post: { tags: ['Goods Receipts'], summary: 'Idempotently post GRN into inventory ledger', responses: envelopeSuccess('Posted') } },
    '/inventory/balances': { get: { tags: ['Inventory'], summary: 'Get stock balances with available qty', responses: envelopeSuccess('Balances') } },
    '/inventory/ledger': { get: { tags: ['Inventory'], summary: 'Read immutable inventory movement ledger', responses: envelopeSuccess('Ledger') } },
    '/inventory/adjustments': { post: { tags: ['Inventory'], summary: 'Record auditable stock adjustment', responses: envelopeSuccess('Adjusted') } },
    '/inventory/transfers': { post: { tags: ['Inventory'], summary: 'Execute inter-warehouse stock transfer', responses: envelopeSuccess('Transferred') } },
    '/materials': {
      get: { tags: ['Materials'], summary: 'List materials', responses: envelopeSuccess('Materials') },
      post: { tags: ['Materials'], summary: 'Create material master record', responses: envelopeSuccess('Created') },
    },
    '/bom': {
      get: { tags: ['BOM'], summary: 'List BOM headers and versions', responses: envelopeSuccess('BOMs') },
      post: { tags: ['BOM'], summary: 'Create BOM with circular dependency validation', responses: envelopeSuccess('Created') },
    },
    '/bom/products/{id}/variants': {
      get: { tags: ['BOM'], summary: 'List product variants', responses: envelopeSuccess('Variants') },
      post: { tags: ['BOM'], summary: 'Create product variant', responses: envelopeSuccess('Created') },
    },
    '/bom/{id}/approve': { post: { tags: ['BOM'], summary: 'Approve and activate BOM version', responses: envelopeSuccess('Approved') } },
    '/work-orders': {
      get: { tags: ['Work Orders'], summary: 'List work orders', responses: envelopeSuccess('Work orders') },
      post: { tags: ['Work Orders'], summary: 'Create work order against approved BOM', requestBody: jsonBody('#/components/schemas/WorkOrderCreateRequest'), responses: envelopeSuccess('Created') },
    },
    '/work-orders/{id}/reservations': { post: { tags: ['Work Orders'], summary: 'Atomically reserve raw materials (anti-over-allocation)', responses: envelopeSuccess('Reserved') } },
    '/work-orders/{id}/release': { post: { tags: ['Work Orders'], summary: 'Release work order after availability check', responses: envelopeSuccess('Released') } },
    '/work-orders/{id}/start': { post: { tags: ['Work Orders'], summary: 'Start production and create batch', responses: envelopeSuccess('Started') } },
    '/work-orders/{id}/material-issues': { post: { tags: ['Work Orders'], summary: 'Issue reserved materials to work order', responses: envelopeSuccess('Issued') } },
    '/work-orders/{id}/material-returns': { post: { tags: ['Work Orders'], summary: 'Return unused issued materials to inventory ledger', responses: envelopeSuccess('Returned') } },
    '/work-orders/{id}/operations': {
      get: { tags: ['Work Orders'], summary: 'List work order operations', responses: envelopeSuccess('Operations') },
      post: { tags: ['Work Orders'], summary: 'Add routing operation to work order', responses: envelopeSuccess('Created') },
    },
    '/work-orders/{id}/complete': { post: { tags: ['Work Orders'], summary: 'Complete production and post finished goods', responses: envelopeSuccess('Completed') } },
    '/production/batches/{id}/genealogy': { get: { tags: ['Production'], summary: 'Trace Supplier -> GRN -> Lot -> Batch -> QC -> Dispatch', responses: envelopeSuccess('Genealogy') } },
    '/quality/plans': {
      get: { tags: ['Quality'], summary: 'List quality inspection plans', responses: envelopeSuccess('Plans') },
      post: { tags: ['Quality'], summary: 'Create quality inspection plan', responses: envelopeSuccess('Created') },
    },
    '/quality/inspections': {
      get: { tags: ['Quality'], summary: 'List quality inspections', responses: envelopeSuccess('Inspections') },
      post: { tags: ['Quality'], summary: 'Record inspection (auto-places hold on failure)', responses: envelopeSuccess('Recorded') },
    },
    '/quality/inspections/{id}/release': { post: { tags: ['Quality'], summary: 'Release quality hold (authorized quality inspector only)', responses: envelopeSuccess('Released') } },
    '/dispatch': {
      get: { tags: ['Dispatch'], summary: 'List dispatch orders', responses: envelopeSuccess('Dispatch list') },
      post: { tags: ['Dispatch'], summary: 'Create dispatch order (enforces quality release)', requestBody: jsonBody('#/components/schemas/DispatchCreateRequest'), responses: envelopeSuccess('Created') },
    },
    '/dispatch/{id}/ship': { post: { tags: ['Dispatch'], summary: 'Ship dispatch order & deduct finished goods', responses: envelopeSuccess('Shipped') } },
    '/dispatch/{id}/tracking-events': { post: { tags: ['Dispatch'], summary: 'Append carrier tracking event', responses: envelopeSuccess('Appended') } },
    '/dispatch/tracking/{trackingNumber}': { get: { tags: ['Dispatch'], summary: 'Lookup shipment tracking status', responses: envelopeSuccess('Tracking') } },
    '/finance/invoices': { get: { tags: ['Finance'], summary: 'List supplier invoices (supplier-scoped for SUPPLIER role)', responses: envelopeSuccess('Invoices') } },
    '/finance/invoices/{id}/pay': { post: { tags: ['Finance'], summary: 'Idempotently pay supplier invoice', responses: envelopeSuccess('Paid') } },
    '/finance/invoices/{id}/refund': { post: { tags: ['Finance'], summary: 'Idempotently refund/credit paid invoice', responses: envelopeSuccess('Refunded') } },
    '/planning/mrp/run': { post: { tags: ['Planning'], summary: 'Execute multi-level MRP calculation via FastAPI service', responses: envelopeSuccess('MRP result') } },
    '/planning/capacity': { post: { tags: ['Planning'], summary: 'Evaluate work center capacity bottlenecks via FastAPI', responses: envelopeSuccess('Capacity result') } },
    '/planning/forecast': { post: { tags: ['Planning'], summary: 'Generate moving-average demand forecast via FastAPI', responses: envelopeSuccess('Forecast result') } },
    '/planning/analytics/overview': { get: { tags: ['Analytics'], summary: 'Get operational analytics reports', responses: envelopeSuccess('Analytics') } },
    '/integrations/webhooks/{source}': { post: { tags: ['Integrations'], summary: 'Receive HMAC-verified webhook', responses: envelopeSuccess('Accepted') } },
    '/integrations/import': { post: { tags: ['Integrations'], summary: 'Validate & import CSV or X12 EDI 850 file', responses: envelopeSuccess('Imported') } },
    '/audit-logs': { get: { tags: ['Audit'], summary: 'Query immutable audit log trail', responses: envelopeSuccess('Audit logs') } },
  },
};
