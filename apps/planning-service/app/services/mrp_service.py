from app.algorithms.mrp_engine import run_mrp_explosion
from app.schemas.mrp import (
    MrpCalculateRequest,
    MrpCalculateResponse,
    MrpMaterialRequirement,
    PlannedPurchaseRecommendation,
)


def calculate_mrp(payload: MrpCalculateRequest) -> MrpCalculateResponse:
    return run_mrp_explosion(payload)


def extract_shortages(payload: MrpCalculateRequest) -> list[MrpMaterialRequirement]:
    result = run_mrp_explosion(payload)
    return [r for r in result.requirements if r.net_requirement > 0 or r.below_reorder_point]


def extract_reorder_recommendations(payload: MrpCalculateRequest) -> list[PlannedPurchaseRecommendation]:
    result = run_mrp_explosion(payload)
    return result.recommendations
