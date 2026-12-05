from decimal import Decimal
from pydantic import BaseModel


class SupplierPerformanceMetric(BaseModel):
    supplier_id: str
    supplier_code: str
    supplier_name: str
    total_orders: int
    on_time_orders: int
    on_time_rate_pct: Decimal
    accepted_qty: Decimal
    rejected_qty: Decimal
    quality_acceptance_pct: Decimal
    composite_score: Decimal


class InventoryAgingBucket(BaseModel):
    material_id: str
    sku: str
    material_name: str
    lot_number: str
    days_in_stock: int
    aging_bucket: str
    quantity_on_hand: Decimal
    valuation: Decimal


class ProductionYieldMetric(BaseModel):
    work_order_number: str
    product_name: str
    batch_number: str
    planned_qty: Decimal
    output_qty: Decimal
    scrap_qty: Decimal
    yield_pct: Decimal
    scrap_pct: Decimal


class OrderFulfillmentMetric(BaseModel):
    total_dispatch_orders: int
    delivered_on_time: int
    in_transit: int
    pending_or_ready: int
    fulfillment_rate_pct: Decimal


class DowntimeMetric(BaseModel):
    plant_code: str
    work_center: str
    reason_code: str
    events_count: int
    total_downtime_minutes: int
    avg_downtime_minutes: Decimal
