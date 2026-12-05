from fastapi import APIRouter, Depends, Request
from app.core.security import verify_internal_service_key
from app.schemas.common import ApiMeta, ApiResponse
from app.schemas.planning import (
    CapacityPlanRequest,
    CapacityPlanResponse,
    ForecastRequest,
    ForecastResponse,
)
from app.services.forecasting_service import (
    calculate_capacity_plan,
    generate_demand_forecast,
)

router = APIRouter(
    prefix="/api/v1/planning",
    tags=["Production Planning"],
    dependencies=[Depends(verify_internal_service_key)],
)


@router.post("/capacity", response_model=ApiResponse[CapacityPlanResponse])
def post_capacity_plan(payload: CapacityPlanRequest, request: Request):
    result = calculate_capacity_plan(payload)
    return ApiResponse(
        message="Capacity evaluation completed",
        data=result,
        meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
    )


@router.post("/forecast", response_model=ApiResponse[ForecastResponse])
def post_demand_forecast(payload: ForecastRequest, request: Request):
    result = generate_demand_forecast(payload)
    return ApiResponse(
        message="Demand forecast baseline generated",
        data=result,
        meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
    )
