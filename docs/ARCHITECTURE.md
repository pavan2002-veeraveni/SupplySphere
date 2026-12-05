# SupplySphere — Architecture Diagrams

All diagrams below reflect the implemented and target SupplySphere architecture.

## 1. High-Level System Architecture

```mermaid
flowchart TB
    User["Manufacturing Users & Suppliers"] --> Web["Next.js Frontend (apps/web)"]
    Web -->|"HTTPS / REST + Bearer JWT"| Api["Express API Gateway (apps/api)"]
    Api -->|"Auth & RBAC"| AuthMod["Auth, RBAC, Audit"]
    Api -->|"Core Business Modules"| CoreMod["Procurement, Inventory, BOM, Work Orders, Quality, Dispatch"]
    Api -->|"Internal REST + Service Key"| Planning["FastAPI Microservice (apps/planning-service)"]
    CoreMod -->|"Prisma Transactions + Row Locks"| PG[("PostgreSQL 16")]
    Planning -->|"Read-only Queries"| PG
    Api -->|"Queues & Cache"| Redis[("Redis 7")]
    Redis --> Worker["BullMQ Background Worker"]
    Worker --> PG
```

## 2. Frontend / Backend Communication

```mermaid
sequenceDiagram
    participant UI as Next.js Client (TanStack Query)
    participant API as Express API (/api/v1)
    participant Auth as Auth & Scope Middleware
    participant Svc as Domain Service + Prisma
    participant Fast as FastAPI Planning Service

    UI->>API: HTTP Request + Bearer JWT + X-Request-Id
    API->>Auth: Verify JWT & Check Role/Plant/Warehouse/Supplier Scope
    alt Unauthorized
        Auth-->>UI: 401 / 403 Standardized Error Envelope
    else Authorized
        alt Core Transactional Request
            Auth->>Svc: Execute inside DB Transaction
            Svc-->>UI: 200/201 { success: true, data, meta: { requestId } }
        else Planning / Analytics Request
            Auth->>Fast: Forward with X-Internal-Service-Key
            Fast-->>API: Deterministic Calculation / Report
            API-->>UI: 200 { success: true, data, meta: { requestId } }
        end
    end
```

## 3. Database ER Overview

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ PLANTS : has
    PLANTS ||--o{ WAREHOUSES : contains
    WAREHOUSES ||--o{ WAREHOUSE_BINS : contains
    SUPPLIERS ||--o{ PURCHASE_ORDERS : fulfills
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : contains
    PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : receives
    GOODS_RECEIPTS ||--o{ GOODS_RECEIPT_ITEMS : records
    MATERIALS ||--o{ INVENTORY_BALANCES : tracks
    MATERIALS ||--o{ INVENTORY_LEDGER : logs
    MATERIALS ||--o{ INVENTORY_LOTS : batches
    PRODUCTS ||--o{ BOM_HEADERS : defines
    BOM_HEADERS ||--o{ BOM_VERSIONS : versions
    BOM_VERSIONS ||--o{ BOM_COMPONENTS : requires
    WORK_ORDERS }o--|| BOM_VERSIONS : builds_with
    WORK_ORDERS ||--o{ MATERIAL_RESERVATIONS : reserves
    WORK_ORDERS ||--o{ PRODUCTION_BATCHES : produces
    PRODUCTION_BATCHES ||--o{ QUALITY_INSPECTIONS : undergoes
    PRODUCTION_BATCHES ||--o{ DISPATCH_ITEMS : ships_in
    DISPATCH_ORDERS ||--o{ DISPATCH_ITEMS : contains
    DISPATCH_ORDERS ||--o{ SHIPMENTS : fulfills
```

## 4. Procurement Workflow

```mermaid
flowchart LR
    Req["Purchase Requisition"] --> DraftPO["PO: DRAFT"]
    DraftPO -->|"Submit"| PendingApp["PO: PENDING_APPROVAL"]
    PendingApp -->|"Check Supplier Active & Approval Limit"| Approved["PO: APPROVED"]
    Approved -->|"Send to Supplier"| Sent["PO: SENT"]
    Sent -->|"Partial Receipt"| Partial["PO: PARTIALLY_RECEIVED"]
    Partial -->|"Final Receipt"| Received["PO: RECEIVED"]
    Sent -->|"Full Receipt"| Received
    DraftPO -->|"Cancel"| Cancelled["PO: CANCELLED"]
```

## 5. Inventory Workflow

```mermaid
flowchart TD
    Event["Stock Event: GRN Post / Transfer / Issue / Adjustment / Output / Dispatch"] --> Idemp{"Idempotency Key Seen?"}
    Idemp -->|"Yes"| ReturnCached["Return Recorded Result"]
    Idemp -->|"No"| Tx["Begin PostgreSQL Transaction"]
    Tx --> Lock["Lock inventory_balances row FOR UPDATE"]
    Lock --> Validate{"Sufficient Stock / Valid Location?"}
    Validate -->|"No"| Rollback["Rollback & Return 409/400"]
    Validate -->|"Yes"| Ledger["Insert Immutable inventory_ledger Row"]
    Ledger --> Balance["Update inventory_balances"]
    Balance --> Audit["Write audit_logs & idempotency_records"]
    Audit --> Commit["Commit Transaction"]
```

## 6. Production Workflow

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PLANNED : Schedule & Assign BOM Version
    PLANNED --> MATERIAL_CHECK : Check Availability
    MATERIAL_CHECK --> RELEASED : Atomic Reservations Succeed
    RELEASED --> IN_PROGRESS : Issue Materials & Start Batch
    IN_PROGRESS --> ON_HOLD : Quality / Machine Issue
    ON_HOLD --> IN_PROGRESS : Issue Resolved
    IN_PROGRESS --> COMPLETED : Record Output & Scrap
    IN_PROGRESS --> FAILED : Critical Production Failure
    DRAFT --> CANCELLED
    PLANNED --> CANCELLED : Release Reservations
    RELEASED --> CANCELLED : Release Reservations
```

## 7. MRP Calculation Workflow

```mermaid
flowchart LR
    Demand["Production Demand (Products & Qty)"] --> BOM["Resolve Approved Effective BOM Version"]
    BOM --> Explode["Multi-level BOM Explosion + Scrap Factor"]
    Explode --> Gross["Gross Material Requirements"]
    Stock["On-Hand Stock - Reserved Stock + Safety Stock"] --> Net["Net Requirement = max(0, Gross - Available + SafetyStock)"]
    Gross --> Net
    Net -->|"Net > 0 or Below Reorder Point"| Rec["Planned Purchase Recommendation + Assumptions"]
```

## 8. Authentication Workflow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Express Auth Controller
    participant DB as PostgreSQL (users, refresh_tokens)

    C->>A: POST /api/v1/auth/login (email, password)
    A->>DB: Lookup user & verify Argon2/bcrypt password hash
    A->>DB: Store hashed refresh token family
    A-->>C: Access JWT (15m) + Refresh Token (7d)
    C->>A: POST /api/v1/auth/refresh (refreshToken)
    A->>DB: Validate token hash & check reuse/revocation
    alt Reuse Detected
        A->>DB: Revoke entire token family
        A-->>C: 401 TOKEN_REUSE_DETECTED
    else Valid
        A->>DB: Rotate refresh token (revoke old, issue new)
        A-->>C: New Access JWT + New Refresh Token
    end
```

## 9. Dispatch Workflow

```mermaid
flowchart LR
    Batch["Completed Production Batch"] --> QI["Final Quality Inspection"]
    QI -->|"FAIL"| Hold["Quality Hold Created (Blocks Dispatch)"]
    Hold -->|"Inspector Release"| Eligible["Batch Eligible for Dispatch"]
    QI -->|"PASS"| Eligible
    Eligible --> DO["Create Dispatch Order & Allocate Batch"]
    DO --> Ship["Ship Order: Deduct Finished Goods Ledger + Create Shipment"]
    Ship --> Track["Update Tracking Events (Carrier Sandbox)"]
    Track --> Deliver["Delivery Confirmation"]
```

## 10. CI/CD Pipeline

```mermaid
flowchart LR
    Push["PR / Push to main"] --> Lint["Format & ESLint & TypeScript Check"]
    Lint --> Tests["Frontend Vitest + Backend Vitest + Python Pytest"]
    Tests --> Prisma["Prisma Schema & Migration Validation"]
    Prisma --> Sec["Dependency & Secret Security Scan"]
    Sec --> Docker["Docker Multi-Service Build"]
    Docker -->|"main branch"| Staging["Deploy to Staging"]
    Staging -->|"Manual Environment Approval"| Prod["Production Release"]
```
