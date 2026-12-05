from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)
AUTH_HEADER = {"X-Internal-Service-Key": settings.internal_service_secret}


def test_capacity_plan_detects_bottleneck():
    payload = {
        "work_centers": [
            {"work_center": "ASSEMBLY-LINE-1", "available_hours": "8", "efficiency_factor": "1.0"},
            {"work_center": "CNC-CELL-1", "available_hours": "10", "efficiency_factor": "0.9"},
        ],
        "work_orders": [
            {"work_order_id": "WO-1", "work_center": "ASSEMBLY-LINE-1", "planned_qty": "20", "planned_minutes_per_unit": "30"},
            {"work_order_id": "WO-2", "work_center": "CNC-CELL-1", "planned_qty": "10", "planned_minutes_per_unit": "20"},
        ],
    }
    res = client.post("/api/v1/planning/capacity", json=payload, headers=AUTH_HEADER)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["feasible"] is False
    assert data["bottleneck_work_centers"] == ["ASSEMBLY-LINE-1"]
    centers = {c["work_center"]: c for c in data["work_centers"]}
    assert centers["ASSEMBLY-LINE-1"]["utilization_pct"] == "125.00"
    assert centers["CNC-CELL-1"]["overloaded"] is False


def test_demand_forecast_baseline():
    payload = {
        "product_id": "prod-pump",
        "historical_demand": ["80", "90", "100", "110"],
        "window_size": 4,
        "horizon_periods": 3,
    }
    res = client.post("/api/v1/planning/forecast", json=payload, headers=AUTH_HEADER)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["baseline_average"] == "95.0000"
    assert len(data["forecast"]) == 3
    assert float(data["forecast"][0]["forecast_qty"]) > 95.0
