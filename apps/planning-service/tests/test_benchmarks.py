import time
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.algorithms.mrp_engine import run_mrp_explosion
from app.schemas.mrp import MrpCalculateRequest

client = TestClient(app)
AUTH_HEADER = {"X-Internal-Service-Key": settings.internal_service_secret}


def test_multilevel_recursive_bom_explosion():
    # Top product PUMP -> sub-assembly MOTOR_KIT -> raw COPPER_WIRE
    payload = {
        "planning_date": "2026-12-06",
        "demands": [{"product_id": "prod-pump", "quantity": "10"}],
        "bom_definitions": [
            {
                "product_id": "prod-pump",
                "bom_version_id": "v1",
                "version_number": 1,
                "is_approved": True,
                "components": [{"material_id": "mat-sub-motor", "uom": "EA", "quantity_per_unit": "1"}],
            },
            {
                "product_id": "prod-sub-motor",
                "product_material_id": "mat-sub-motor",
                "bom_version_id": "v1-sub",
                "version_number": 1,
                "is_approved": True,
                "components": [{"material_id": "mat-copper", "uom": "KG", "quantity_per_unit": "3"}],
            },
        ],
        "materials": [
            {
                "material_id": "mat-sub-motor",
                "sku": "SUB-MOTOR",
                "name": "Motor Subassembly",
                "uom": "EA",
                "on_hand_qty": "4",  # 10 needed - 4 on hand = 6 subassemblies to build -> 18 KG copper
                "produced_by_product_id": "prod-sub-motor",
            },
            {
                "material_id": "mat-copper",
                "sku": "RAW-COPPER",
                "name": "Copper Winding Wire",
                "uom": "KG",
                "on_hand_qty": "5",
                "safety_stock": "2",
            },
        ],
    }

    res = client.post("/api/v1/mrp/calculate", json=payload, headers=AUTH_HEADER)
    assert res.status_code == 200
    reqs = {r["sku"]: r for r in res.json()["data"]["requirements"]}
    assert reqs["SUB-MOTOR"]["gross_requirement"] == "10.0000"
    assert reqs["RAW-COPPER"]["gross_requirement"] == "18.0000"
    # 18 gross - 5 on_hand + 2 safety = 15 net
    assert reqs["RAW-COPPER"]["net_requirement"] == "15.0000"


def test_mrp_500_sku_benchmark_under_250ms():
    materials = [
        {
            "material_id": f"m-{i}",
            "sku": f"SKU-{i:04d}",
            "name": f"Component {i}",
            "uom": "EA",
            "on_hand_qty": Decimal("50"),
            "safety_stock": Decimal("10"),
            "reorder_point": Decimal("20"),
            "unit_cost": Decimal("12.50"),
        }
        for i in range(500)
    ]
    components = [
        {"material_id": f"m-{i}", "uom": "EA", "quantity_per_unit": Decimal("2")}
        for i in range(500)
    ]
    req = MrpCalculateRequest.model_validate(
        {
            "demands": [{"product_id": "prod-bench", "quantity": Decimal("100")}],
            "bom_definitions": [
                {
                    "product_id": "prod-bench",
                    "bom_version_id": "v1",
                    "version_number": 1,
                    "is_approved": True,
                    "components": components,
                }
            ],
            "materials": materials,
        }
    )

    t0 = time.perf_counter()
    res = run_mrp_explosion(req)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert len(res.requirements) == 500
    assert elapsed_ms < 250.0, f"500-SKU MRP took {elapsed_ms:.2f}ms"
