import os
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.api.routes.analytics import get_operational_reader
from app.repositories.operational_reader import OperationalReadRepository


@pytest.mark.skipif(os.getenv("RUN_PG_TESTS") != "true", reason="Live PostgreSQL tests require RUN_PG_TESTS=true")
def test_fastapi_live_postgresql_analytics_and_ready():
    # Ensure no dependency override masks real PostgreSQL SQL queries
    app.dependency_overrides.clear()
    db_url = os.environ["PLANNING_DATABASE_URL"]
    settings.planning_database_url = db_url
    app.dependency_overrides[get_operational_reader] = lambda: OperationalReadRepository(database_url=db_url)

    client = TestClient(app)
    headers = {"X-Internal-Service-Key": settings.internal_service_secret}

    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "connected"

    r1 = client.get("/api/v1/analytics/supplier-performance", headers=headers)
    assert r1.status_code == 200
    assert len(r1.json()["data"]) >= 4

    r2 = client.get("/api/v1/analytics/inventory-aging", headers=headers)
    assert r2.status_code == 200
    assert len(r2.json()["data"]) >= 5

    r3 = client.get("/api/v1/analytics/production-yield", headers=headers)
    assert r3.status_code == 200
    assert len(r3.json()["data"]) >= 2

    r4 = client.get("/api/v1/analytics/order-fulfillment", headers=headers)
    assert r4.status_code == 200
    assert r4.json()["data"]["total_dispatch_orders"] >= 1

    r5 = client.get("/api/v1/analytics/downtime", headers=headers)
    assert r5.status_code == 200
    assert len(r5.json()["data"]) >= 1
