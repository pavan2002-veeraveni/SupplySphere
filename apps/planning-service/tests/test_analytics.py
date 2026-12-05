from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app
from app.api.routes.analytics import get_operational_reader
from app.core.config import settings

AUTH_HEADER = {"X-Internal-Service-Key": settings.internal_service_secret}


class FakeOperationalReader:
    def fetch_supplier_performance_rows(self, start_date=None, end_date=None):
        return [
            {
                "supplier_id": "sup-1",
                "supplier_code": "SUP-001",
                "supplier_name": "Apex Motors",
                "total_orders": 10,
                "on_time_orders": 9,
                "accepted_qty": Decimal("950"),
                "rejected_qty": Decimal("50"),
            }
        ]

    def fetch_inventory_aging_rows(self):
        now = datetime.now(timezone.utc)
        return [
            {
                "material_id": "mat-1",
                "sku": "MAT-01",
                "material_name": "Rotor",
                "lot_number": "LOT-A",
                "received_at": now - timedelta(days=45),
                "quantity_on_hand": Decimal("100"),
                "unit_cost": Decimal("25.50"),
            }
        ]

    def fetch_production_yield_rows(self):
        return [
            {
                "work_order_number": "WO-1001",
                "product_name": "Industrial Pump",
                "batch_number": "BATCH-1001",
                "planned_qty": Decimal("100"),
                "output_qty": Decimal("95"),
                "scrap_qty": Decimal("5"),
            }
        ]

    def fetch_order_fulfillment_row(self):
        return {
            "total_dispatch_orders": 20,
            "delivered_on_time": 18,
            "in_transit": 1,
            "pending_or_ready": 1,
        }

    def fetch_downtime_rows(self):
        return [
            {
                "plant_code": "PLT-1",
                "work_center": "LINE-A",
                "reason_code": "BEARING_JAM",
                "events_count": 3,
                "total_downtime_minutes": 90,
            }
        ]


app.dependency_overrides[get_operational_reader] = lambda: FakeOperationalReader()
client = TestClient(app)


def test_analytics_endpoints():
    r1 = client.get("/api/v1/analytics/supplier-performance", headers=AUTH_HEADER)
    assert r1.status_code == 200
    assert r1.json()["data"][0]["on_time_rate_pct"] == "90.00"
    assert r1.json()["data"][0]["quality_acceptance_pct"] == "95.00"
    assert r1.json()["data"][0]["composite_score"] == "92.50"

    r2 = client.get("/api/v1/analytics/inventory-aging", headers=AUTH_HEADER)
    assert r2.status_code == 200
    assert r2.json()["data"][0]["aging_bucket"] == "31-60_DAYS"
    assert r2.json()["data"][0]["valuation"] == "2550.00"

    r3 = client.get("/api/v1/analytics/production-yield", headers=AUTH_HEADER)
    assert r3.status_code == 200
    assert r3.json()["data"][0]["yield_pct"] == "95.00"

    r4 = client.get("/api/v1/analytics/order-fulfillment", headers=AUTH_HEADER)
    assert r4.status_code == 200
    assert r4.json()["data"]["fulfillment_rate_pct"] == "90.00"

    r5 = client.get("/api/v1/analytics/downtime", headers=AUTH_HEADER)
    assert r5.status_code == 200
    assert r5.json()["data"][0]["avg_downtime_minutes"] == "30.00"
