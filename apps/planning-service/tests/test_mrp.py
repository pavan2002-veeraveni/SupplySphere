from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)
AUTH_HEADER = {"X-Internal-Service-Key": settings.internal_service_secret}


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_mrp_requires_service_key():
    res = client.post("/api/v1/mrp/calculate", json={})
    assert res.status_code == 401


def test_industrial_pump_mrp_calculation_with_reservations_and_unit_conversion():
    payload = {
        "planning_date": "2026-12-05",
        "demands": [{"product_id": "prod-pump", "quantity": "100"}],
        "bom_definitions": [
            {
                "product_id": "prod-pump",
                "bom_version_id": "bom-v1",
                "version_number": 1,
                "is_approved": False,
                "components": [
                    {"material_id": "mat-motor", "uom": "EA", "quantity_per_unit": "99", "scrap_factor": "0"}
                ],
            },
            {
                "product_id": "prod-pump",
                "bom_version_id": "bom-v2",
                "version_number": 2,
                "is_approved": True,
                "components": [
                    {"material_id": "mat-motor", "uom": "EA", "quantity_per_unit": "1", "scrap_factor": "0"},
                    {"material_id": "mat-shaft", "uom": "EA", "quantity_per_unit": "1", "scrap_factor": "0"},
                    {"material_id": "mat-bearing", "uom": "EA", "quantity_per_unit": "2", "scrap_factor": "0"},
                    {"material_id": "mat-seal", "uom": "G", "quantity_per_unit": "500", "scrap_factor": "0"},
                ],
            },
        ],
        "materials": [
            {
                "material_id": "mat-motor",
                "sku": "MAT-MOTOR",
                "name": "Electric Motor",
                "uom": "EA",
                "on_hand_qty": "90",
                "reserved_qty": "10",  # Available = 80 -> Net = 20
                "incoming_po_qty": "0",
                "safety_stock": "0",
                "reorder_point": "10",
                "min_order_qty": "5",
                "lead_time_days": 5,
                "unit_cost": "120.00",
            },
            {
                "material_id": "mat-shaft",
                "sku": "MAT-SHAFT",
                "name": "Steel Shaft",
                "uom": "EA",
                "on_hand_qty": "120",
                "reserved_qty": "0",
                "incoming_po_qty": "0",
                "safety_stock": "0",
                "reorder_point": "10",
                "min_order_qty": "10",
                "lead_time_days": 4,
                "unit_cost": "35.00",
            },
            {
                "material_id": "mat-bearing",
                "sku": "MAT-BEARING",
                "name": "Ball Bearing",
                "uom": "EA",
                "on_hand_qty": "150",
                "reserved_qty": "0",
                "incoming_po_qty": "0",
                "safety_stock": "0",
                "reorder_point": "20",
                "min_order_qty": "10",
                "lead_time_days": 3,
                "unit_cost": "8.50",
            },
            {
                "material_id": "mat-seal",
                "sku": "MAT-SEAL",
                "name": "Rubber Seal Compound",
                "uom": "KG",
                "on_hand_qty": "40",
                "reserved_qty": "0",
                "incoming_po_qty": "0",
                "safety_stock": "5",
                "reorder_point": "10",
                "min_order_qty": "5",
                "lead_time_days": 2,
                "unit_cost": "15.00",
            },
        ],
        "unit_conversions": [{"from_uom": "G", "to_uom": "KG", "factor": "0.001"}],
    }

    res = client.post("/api/v1/mrp/calculate", json=payload, headers=AUTH_HEADER)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True

    reqs = {r["sku"]: r for r in body["data"]["requirements"]}
    assert reqs["MAT-MOTOR"]["gross_requirement"] == "100.0000"
    assert reqs["MAT-MOTOR"]["available_qty"] == "80.0000"
    assert reqs["MAT-MOTOR"]["net_requirement"] == "20.0000"

    assert reqs["MAT-SHAFT"]["net_requirement"] == "0.0000"
    assert reqs["MAT-BEARING"]["gross_requirement"] == "200.0000"
    assert reqs["MAT-BEARING"]["net_requirement"] == "50.0000"

    # 100 * 500g = 50kg gross; 40kg available + 5kg safety => net 15kg
    assert reqs["MAT-SEAL"]["gross_requirement"] == "50.0000"
    assert reqs["MAT-SEAL"]["net_requirement"] == "15.0000"

    shortages_res = client.post("/api/v1/mrp/shortages", json=payload, headers=AUTH_HEADER)
    assert shortages_res.status_code == 200
    shortage_skus = {s["sku"] for s in shortages_res.json()["data"]}
    assert shortage_skus == {"MAT-MOTOR", "MAT-BEARING", "MAT-SEAL"}

    reorder_res = client.post("/api/v1/mrp/reorder-recommendations", json=payload, headers=AUTH_HEADER)
    assert reorder_res.status_code == 200
    recs = {r["sku"]: r for r in reorder_res.json()["data"]}
    assert recs["MAT-MOTOR"]["estimated_cost"] == "2400.00"
    assert recs["MAT-MOTOR"]["expected_delivery_date"] == "2026-12-10"


def test_missing_unit_conversion_returns_400():
    payload = {
        "demands": [{"product_id": "p1", "quantity": "10"}],
        "bom_definitions": [
            {
                "product_id": "p1",
                "bom_version_id": "v1",
                "version_number": 1,
                "is_approved": True,
                "components": [{"material_id": "m1", "uom": "LB", "quantity_per_unit": "2"}],
            }
        ],
        "materials": [
            {
                "material_id": "m1",
                "sku": "M1",
                "name": "Steel",
                "uom": "KG",
                "on_hand_qty": "5",
            }
        ],
    }
    res = client.post("/api/v1/mrp/calculate", json=payload, headers=AUTH_HEADER)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "MRP_CALCULATION_ERROR"
