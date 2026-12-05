from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Protocol, Any
from app.schemas.analytics import (
    DowntimeMetric,
    InventoryAgingBucket,
    OrderFulfillmentMetric,
    ProductionYieldMetric,
    SupplierPerformanceMetric,
)
from app.utils.decimal_math import d, round_money, round_pct, round_qty


class AnalyticsReaderProtocol(Protocol):
    def fetch_supplier_performance_rows(self, start_date: date | None = None, end_date: date | None = None) -> list[dict[str, Any]]: ...
    def fetch_inventory_aging_rows(self) -> list[dict[str, Any]]: ...
    def fetch_production_yield_rows(self) -> list[dict[str, Any]]: ...
    def fetch_order_fulfillment_row(self) -> dict[str, Any]: ...
    def fetch_downtime_rows(self) -> list[dict[str, Any]]: ...


def _classify_aging_bucket(days: int) -> str:
    if days <= 30:
        return "0-30_DAYS"
    if days <= 60:
        return "31-60_DAYS"
    if days <= 90:
        return "61-90_DAYS"
    return "90+_DAYS"


def build_supplier_performance(
    reader: AnalyticsReaderProtocol, start_date: date | None = None, end_date: date | None = None
) -> list[SupplierPerformanceMetric]:
    rows = reader.fetch_supplier_performance_rows(start_date=start_date, end_date=end_date)
    metrics: list[SupplierPerformanceMetric] = []
    for row in rows:
        total_orders = int(row.get("total_orders", 0))
        on_time = int(row.get("on_time_orders", 0))
        accepted = d(row.get("accepted_qty", 0))
        rejected = d(row.get("rejected_qty", 0))
        total_qty = accepted + rejected

        on_time_rate = (Decimal(on_time) / Decimal(total_orders) * Decimal("100")) if total_orders > 0 else Decimal("100")
        quality_rate = (accepted / total_qty * Decimal("100")) if total_qty > 0 else Decimal("100")
        composite = (on_time_rate * Decimal("0.5")) + (quality_rate * Decimal("0.5"))

        metrics.append(
            SupplierPerformanceMetric(
                supplier_id=row["supplier_id"],
                supplier_code=row["supplier_code"],
                supplier_name=row["supplier_name"],
                total_orders=total_orders,
                on_time_orders=on_time,
                on_time_rate_pct=round_pct(on_time_rate),
                accepted_qty=round_qty(accepted),
                rejected_qty=round_qty(rejected),
                quality_acceptance_pct=round_pct(quality_rate),
                composite_score=round_pct(composite),
            )
        )
    return metrics


def build_inventory_aging(reader: AnalyticsReaderProtocol, reference_time: datetime | None = None) -> list[InventoryAgingBucket]:
    now = reference_time or datetime.now(timezone.utc)
    rows = reader.fetch_inventory_aging_rows()
    buckets: list[InventoryAgingBucket] = []
    for row in rows:
        received_at = row["received_at"]
        if received_at.tzinfo is None:
            received_at = received_at.replace(tzinfo=timezone.utc)
        days = max(0, (now - received_at).days)
        qty = round_qty(d(row["quantity_on_hand"]))
        unit_cost = d(row["unit_cost"])
        buckets.append(
            InventoryAgingBucket(
                material_id=row["material_id"],
                sku=row["sku"],
                material_name=row["material_name"],
                lot_number=row["lot_number"],
                days_in_stock=days,
                aging_bucket=_classify_aging_bucket(days),
                quantity_on_hand=qty,
                valuation=round_money(qty * unit_cost),
            )
        )
    return buckets


def build_production_yield(reader: AnalyticsReaderProtocol) -> list[ProductionYieldMetric]:
    rows = reader.fetch_production_yield_rows()
    metrics: list[ProductionYieldMetric] = []
    for row in rows:
        planned = round_qty(d(row["planned_qty"]))
        output = round_qty(d(row["output_qty"]))
        scrap = round_qty(d(row["scrap_qty"]))
        total_processed = output + scrap
        yield_pct = (output / total_processed * Decimal("100")) if total_processed > 0 else Decimal("0")
        scrap_pct = (scrap / total_processed * Decimal("100")) if total_processed > 0 else Decimal("0")
        metrics.append(
            ProductionYieldMetric(
                work_order_number=row["work_order_number"],
                product_name=row["product_name"],
                batch_number=row["batch_number"],
                planned_qty=planned,
                output_qty=output,
                scrap_qty=scrap,
                yield_pct=round_pct(yield_pct),
                scrap_pct=round_pct(scrap_pct),
            )
        )
    return metrics


def build_order_fulfillment(reader: AnalyticsReaderProtocol) -> OrderFulfillmentMetric:
    row = reader.fetch_order_fulfillment_row()
    total = int(row.get("total_dispatch_orders", 0))
    delivered = int(row.get("delivered_on_time", 0))
    in_transit = int(row.get("in_transit", 0))
    pending = int(row.get("pending_or_ready", 0))
    rate = (Decimal(delivered) / Decimal(total) * Decimal("100")) if total > 0 else Decimal("0")
    return OrderFulfillmentMetric(
        total_dispatch_orders=total,
        delivered_on_time=delivered,
        in_transit=in_transit,
        pending_or_ready=pending,
        fulfillment_rate_pct=round_pct(rate),
    )


def build_downtime_report(reader: AnalyticsReaderProtocol) -> list[DowntimeMetric]:
    rows = reader.fetch_downtime_rows()
    metrics: list[DowntimeMetric] = []
    for row in rows:
        events = int(row["events_count"])
        total_min = int(row["total_downtime_minutes"])
        avg = (Decimal(total_min) / Decimal(events)) if events > 0 else Decimal("0")
        metrics.append(
            DowntimeMetric(
                plant_code=row["plant_code"],
                work_center=row["work_center"],
                reason_code=row["reason_code"],
                events_count=events,
                total_downtime_minutes=total_min,
                avg_downtime_minutes=round_pct(avg),
            )
        )
    return metrics
