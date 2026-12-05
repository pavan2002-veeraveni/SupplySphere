from datetime import date, datetime, timezone
from decimal import Decimal
import os
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from app.core.config import settings


def _normalize_pg_url(raw_url: str) -> str:
    parsed = urlparse(raw_url)
    query_items = [(k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True) if k.lower() != "schema"]
    scheme = "postgresql+psycopg" if parsed.scheme in ("postgresql", "postgres") else parsed.scheme
    return urlunparse(parsed._replace(scheme=scheme, query=urlencode(query_items)))


class OperationalReadRepository:
    """Read-only operational SQL repository for analytics and MRP snapshot queries."""

    def __init__(self, database_url: str | None = None):
        env_fallback = os.getenv("PLANNING_DATABASE_URL") or os.getenv("DATABASE_URL")
        self._database_url = database_url or env_fallback or settings.planning_database_url
        self._engine: Engine | None = None

    def _get_engine(self) -> Engine:
        if self._engine is None:
            url = _normalize_pg_url(self._database_url)
            self._engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})
        return self._engine

    def check_ready(self) -> bool:
        try:
            with self._get_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
            return True
        except Exception:
            return False

    def fetch_supplier_performance_rows(
        self, start_date: date | None = None, end_date: date | None = None
    ) -> list[dict[str, Any]]:
        date_clauses: list[str] = []
        params: dict[str, Any] = {}
        if start_date is not None:
            date_clauses.append("po.created_at >= :start_date")
            params["start_date"] = start_date
        if end_date is not None:
            date_clauses.append("po.created_at <= :end_date")
            params["end_date"] = end_date

        extra_join_cond = (" AND " + " AND ".join(date_clauses)) if date_clauses else ""
        query = text(f"""
            SELECT
                s.id::text AS supplier_id,
                s.code AS supplier_code,
                s.name AS supplier_name,
                COUNT(DISTINCT po.id) AS total_orders,
                COUNT(DISTINCT CASE
                    WHEN gr.posted_at IS NOT NULL AND (po.expected_date IS NULL OR gr.posted_at <= po.expected_date)
                    THEN po.id
                END) AS on_time_orders,
                COALESCE(SUM(gri.accepted_qty), 0) AS accepted_qty,
                COALESCE(SUM(gri.rejected_qty), 0) AS rejected_qty
            FROM suppliers s
            LEFT JOIN purchase_orders po ON po.supplier_id = s.id{extra_join_cond}
            LEFT JOIN goods_receipts gr ON gr.purchase_order_id = po.id AND gr.status = 'POSTED'
            LEFT JOIN goods_receipt_items gri ON gri.goods_receipt_id = gr.id
            WHERE s.deleted_at IS NULL
            GROUP BY s.id, s.code, s.name
            ORDER BY s.code ASC
        """)
        with self._get_engine().connect() as conn:
            rows = conn.execute(query, params).mappings().all()
            return [dict(r) for r in rows]

    def fetch_inventory_aging_rows(self) -> list[dict[str, Any]]:
        query = text("""
            SELECT
                m.id::text AS material_id,
                m.sku AS sku,
                m.name AS material_name,
                COALESCE(il.lot_number, 'UNLOTTED') AS lot_number,
                COALESCE(il.created_at, ib.updated_at) AS received_at,
                ib.quantity_on_hand AS quantity_on_hand,
                ib.unit_cost AS unit_cost
            FROM inventory_balances ib
            JOIN materials m ON m.id = ib.material_id
            LEFT JOIN inventory_lots il ON il.id = ib.lot_id
            WHERE ib.quantity_on_hand > 0
            ORDER BY received_at ASC
        """)
        with self._get_engine().connect() as conn:
            rows = conn.execute(query).mappings().all()
            return [dict(r) for r in rows]

    def fetch_production_yield_rows(self) -> list[dict[str, Any]]:
        query = text("""
            SELECT
                wo.work_order_number,
                p.name AS product_name,
                pb.batch_number,
                wo.planned_qty,
                pb.output_qty,
                pb.scrap_qty
            FROM production_batches pb
            JOIN work_orders wo ON wo.id = pb.work_order_id
            JOIN products p ON p.id = wo.product_id
            ORDER BY pb.created_at DESC
        """)
        with self._get_engine().connect() as conn:
            rows = conn.execute(query).mappings().all()
            return [dict(r) for r in rows]

    def fetch_order_fulfillment_row(self) -> dict[str, Any]:
        query = text("""
            SELECT
                COUNT(*) AS total_dispatch_orders,
                COUNT(*) FILTER (WHERE status = 'DELIVERED') AS delivered_on_time,
                COUNT(*) FILTER (WHERE status IN ('SHIPPED', 'IN_TRANSIT')) AS in_transit,
                COUNT(*) FILTER (WHERE status IN ('DRAFT', 'READY')) AS pending_or_ready
            FROM dispatch_orders
            WHERE status <> 'CANCELLED'
        """)
        with self._get_engine().connect() as conn:
            row = conn.execute(query).mappings().first()
            return dict(row) if row else {
                "total_dispatch_orders": 0,
                "delivered_on_time": 0,
                "in_transit": 0,
                "pending_or_ready": 0,
            }

    def fetch_downtime_rows(self) -> list[dict[str, Any]]:
        query = text("""
            SELECT
                pl.code AS plant_code,
                pd.work_center,
                pd.reason_code,
                COUNT(*) AS events_count,
                COALESCE(SUM(pd.duration_minutes), 0) AS total_downtime_minutes
            FROM production_downtime pd
            JOIN plants pl ON pl.id = pd.plant_id
            GROUP BY pl.code, pd.work_center, pd.reason_code
            ORDER BY total_downtime_minutes DESC
        """)
        with self._get_engine().connect() as conn:
            rows = conn.execute(query).mappings().all()
            return [dict(r) for r in rows]
