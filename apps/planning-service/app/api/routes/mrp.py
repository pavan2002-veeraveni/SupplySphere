from fastapi import APIRouter, Depends, HTTPException, Request, status
from app.core.security import verify_internal_service_key
from app.algorithms.unit_converter import UnitConversionError
from app.schemas.common import ApiMeta, ApiResponse
from app.schemas.mrp import (
    MrpCalculateRequest,
    MrpCalculateResponse,
    MrpMaterialRequirement,
    PlannedPurchaseRecommendation,
)
from app.services.mrp_service import (
    calculate_mrp,
    extract_reorder_recommendations,
    extract_shortages,
)

router = APIRouter(
    prefix="/api/v1/mrp",
    tags=["MRP"],
    dependencies=[Depends(verify_internal_service_key)],
)


@router.post("/calculate", response_model=ApiResponse[MrpCalculateResponse])
def post_mrp_calculate(payload: MrpCalculateRequest, request: Request):
    try:
        result = calculate_mrp(payload)
        return ApiResponse(
            message="MRP calculation completed",
            data=result,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except (ValueError, UnitConversionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MRP_CALCULATION_ERROR", "message": str(exc)},
        ) from exc


@router.post("/shortages", response_model=ApiResponse[list[MrpMaterialRequirement]])
def post_mrp_shortages(payload: MrpCalculateRequest, request: Request):
    try:
        result = extract_shortages(payload)
        return ApiResponse(
            message="Material shortage analysis completed",
            data=result,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except (ValueError, UnitConversionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MRP_SHORTAGE_ERROR", "message": str(exc)},
        ) from exc


@router.post("/reorder-recommendations", response_model=ApiResponse[list[PlannedPurchaseRecommendation]])
def post_mrp_reorder(payload: MrpCalculateRequest, request: Request):
    try:
        result = extract_reorder_recommendations(payload)
        return ApiResponse(
            message="Reorder recommendations generated",
            data=result,
            meta=ApiMeta(request_id=request.headers.get("X-Request-Id")),
        )
    except (ValueError, UnitConversionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MRP_REORDER_ERROR", "message": str(exc)},
        ) from exc
