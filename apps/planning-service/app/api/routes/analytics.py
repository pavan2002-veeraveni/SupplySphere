import csv
import io
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from app.core.security import verify_internal_service_key
from app.repositories.operational_reader import OperationalReadRepository
from app.schemas.analytics import (
    DowntimeMetric,
    InventoryAgingBucket,
    OrderFulfillmentMetric,
    ProductionYieldMetric,
    SupplierPerformanceMetric,
)
from app.schemas.common import ApiMeta, ApiResponse
from app.services.analytics_service import (
    build_downtime_report,
    build_inventory_aging,
    build_order_fulfillment,
    build_production_yield,
    build_supplier_performance,
)

router = APIRouter(
    prefix="/api/v1/analytics",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_service_key)],
)


def get_operational_reader() -> OperationalReadRepository:
    return OperationalReadRepository()


def _handle_db_error(exc: Exception) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "ANALYTICS_DB_UNAVAILABLE",
            "message": f"Operational analytics database unavailable: {type(exc).__name__}",
        },
    )


def _to_csv_response(rows: list, filename: str) -> Response:
    buf = io.StringIO()
    if rows:
        dicts = [r.model_dump(mode="json") for r in rows]
        writer = csv.DictWriter(buf, fieldnames=list(dicts[0].keys()))
        writer.writeheader()
        writer.writerows(dicts)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/supplier-performance", response_model=ApiResponse[list[SupplierPerformanceMetric]])
def get_supplier_performance(
    request: Request,
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    reader: OperationalReadRepository = Depends(get_operational_reader),
):
    try:
        data = build_supplier_performance(reader, start_date=start_date, end_date=end_date)[offset : offset + limit]
        if format == "csv":
            return _to_csv_response(data, "supplier-performance.csv")
        return ApiResponse(
            message="Supplier performance report generated",
            data=data,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except Exception as exc:
        raise _handle_db_error(exc) from exc


@router.get("/inventory-aging", response_model=ApiResponse[list[InventoryAgingBucket]])
def get_inventory_aging(
    request: Request,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    reader: OperationalReadRepository = Depends(get_operational_reader),
):
    try:
        data = build_inventory_aging(reader)[offset : offset + limit]
        if format == "csv":
            return _to_csv_response(data, "inventory-aging.csv")
        return ApiResponse(
            message="Inventory aging report generated",
            data=data,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except Exception as exc:
        raise _handle_db_error(exc) from exc


@router.get("/production-yield", response_model=ApiResponse[list[ProductionYieldMetric]])
def get_production_yield(
    request: Request,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    reader: OperationalReadRepository = Depends(get_operational_reader),
):
    try:
        data = build_production_yield(reader)[offset : offset + limit]
        if format == "csv":
            return _to_csv_response(data, "production-yield.csv")
        return ApiResponse(
            message="Production yield report generated",
            data=data,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except Exception as exc:
        raise _handle_db_error(exc) from exc


@router.get("/order-fulfillment", response_model=ApiResponse[OrderFulfillmentMetric])
def get_order_fulfillment(
    request: Request,
    format: str = Query(default="json", pattern="^(json|csv)$"),
    reader: OperationalReadRepository = Depends(get_operational_reader),
):
    try:
        data = build_order_fulfillment(reader)
        if format == "csv":
            return _to_csv_response([data], "order-fulfillment.csv")
        return ApiResponse(
            message="Order fulfillment report generated",
            data=data,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except Exception as exc:
        raise _handle_db_error(exc) from exc


@router.get("/downtime", response_model=ApiResponse[list[DowntimeMetric]])
def get_downtime(
    request: Request,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    reader: OperationalReadRepository = Depends(get_operational_reader),
):
    try:
        data = build_downtime_report(reader)[offset : offset + limit]
        if format == "csv":
            return _to_csv_response(data, "downtime.csv")
        return ApiResponse(
            message="Production downtime report generated",
            data=data,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except Exception as exc:
        raise _handle_db_error(exc) from exc
