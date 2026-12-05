from app.algorithms.capacity_engine import compute_moving_average_forecast, evaluate_capacity
from app.schemas.planning import (
    CapacityPlanRequest,
    CapacityPlanResponse,
    ForecastRequest,
    ForecastResponse,
)


def calculate_capacity_plan(payload: CapacityPlanRequest) -> CapacityPlanResponse:
    return evaluate_capacity(payload)


def generate_demand_forecast(payload: ForecastRequest) -> ForecastResponse:
    return compute_moving_average_forecast(payload)
