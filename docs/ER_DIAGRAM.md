# SupplySphere — Database ER Diagram

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ PLANTS : owns
    ORGANIZATIONS ||--o{ USERS : employs
    ORGANIZATIONS ||--o{ SUPPLIERS : contracts
    PLANTS ||--o{ WAREHOUSES : houses
    WAREHOUSES ||--o{ WAREHOUSE_BINS : partitions
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
    USERS ||--o{ USER_PLANT_ACCESS : scoped_to
    USERS ||--o{ USER_WAREHOUSE_ACCESS : scoped_to

    SUPPLIERS ||--o{ SUPPLIER_CONTACTS : has
    SUPPLIERS ||--o{ SUPPLIER_ADDRESSES : has
    SUPPLIERS ||--o{ SUPPLIER_DOCUMENTS : provides
    SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : contains
    PURCHASE_ORDERS ||--o{ PURCHASE_APPROVALS : requires
    PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : fulfills
    GOODS_RECEIPTS ||--o{ GOODS_RECEIPT_ITEMS : inspects

    MATERIALS ||--o{ PURCHASE_ORDER_ITEMS : ordered_in
    MATERIALS ||--o{ INVENTORY_LOTS : tracked_by
    MATERIALS ||--o{ INVENTORY_BALANCES : stocked_at
    MATERIALS ||--o{ INVENTORY_LEDGER : recorded_in
    WAREHOUSES ||--o{ INVENTORY_BALANCES : stores
    WAREHOUSE_BINS ||--o{ INVENTORY_BALANCES : locates
    INVENTORY_LOTS ||--o{ INVENTORY_BALANCES : groups

    PRODUCTS ||--o{ BOM_HEADERS : has
    BOM_HEADERS ||--o{ BOM_VERSIONS : versions
    BOM_VERSIONS ||--o{ BOM_COMPONENTS : explodes_into
    MATERIALS ||--o{ BOM_COMPONENTS : consumed_by

    PRODUCTS ||--o{ WORK_ORDERS : produces
    BOM_VERSIONS ||--o{ WORK_ORDERS : governs
    WORK_ORDERS ||--o{ MATERIAL_RESERVATIONS : locks
    WORK_ORDERS ||--o{ MATERIAL_CONSUMPTIONS : consumes
    WORK_ORDERS ||--o{ PRODUCTION_BATCHES : outputs
    PRODUCTION_BATCHES ||--o{ PRODUCTION_OUTPUTS : generates
    PRODUCTION_BATCHES ||--o{ PRODUCTION_SCRAP : loses

    PRODUCTION_BATCHES ||--o{ QUALITY_INSPECTIONS : verified_by
    GOODS_RECEIPTS ||--o{ QUALITY_INSPECTIONS : incoming_qc
    QUALITY_INSPECTIONS ||--o{ QUALITY_DEFECTS : logs
    QUALITY_INSPECTIONS ||--o{ QUALITY_HOLDS : triggers
    QUALITY_HOLDS ||--o{ QUALITY_RELEASES : cleared_by

    DISPATCH_ORDERS ||--o{ DISPATCH_ITEMS : ships
    PRODUCTION_BATCHES ||--o{ DISPATCH_ITEMS : traced_to
    DISPATCH_ORDERS ||--o{ SHIPMENTS : carried_by
    SHIPMENTS ||--o{ SHIPMENT_TRACKING : events
    DISPATCH_ORDERS ||--o{ DELIVERY_CONFIRMATIONS : confirmed_by
```
