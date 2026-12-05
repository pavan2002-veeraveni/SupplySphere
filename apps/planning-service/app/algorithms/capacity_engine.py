from decimal import Decimal
from app.schemas.planning import (
    CapacityPlanRequest,
    CapacityPlanResponse,
    WorkCenterUtilization,
    ForecastRequest,
    ForecastResponse,
    ForecastPoint,
)
from app.utils.decimal_math import d, round_pct, round_qty


def evaluate_capacity(payload: CapacityPlanRequest) -> CapacityPlanResponse:
    demand_by_center: dict[str, Decimal] = {}
    for job in payload.work_orders:
        total_minutes = d(job.planned_minutes_per_unit) * d(job.planned_qty)
        demand_by_center[job.work_center] = demand_by_center.get(job.work_center, Decimal("0")) + total_minutes

    results: list[WorkCenterUtilization] = []
    bottlenecks: list[str] = []

    for wc in payload.work_centers:
        available = d(wc.available_hours) * Decimal("60") * d(wc.efficiency_factor)
        required = demand_by_center.get(wc.work_center, Decimal("0"))
        util_pct = (required / available * Decimal("100")) if available > 0 else Decimal("999.99")
        overloaded = required > available
        if overloaded:
            bottlenecks.append(wc.work_center)
        results.append(
            WorkCenterUtilization(
                work_center=wc.work_center,
                available_minutes=round_qty(available),
                required_minutes=round_qty(required),
                utilization_pct=round_pct(util_pct),
                overloaded=overloaded,
            )
        )

    return CapacityPlanResponse(
        feasible=len(bottlenecks) == 0,
        bottleneck_work_centers=bottlenecks,
        work_centers=results,
        assumptions=[
            "Required minutes = sum(planned_qty * planned_minutes_per_unit) per work center.",
            "Effective available minutes = available_hours * 60 * efficiency_factor.",
        ],
    )


def compute_moving_average_forecast(payload: ForecastRequest) -> ForecastResponse:
    history = [d(v) for v in payload.historical_demand]
    window = min(payload.window_size, len(history))
    recent = history[-window:]
    avg = sum(recent) / Decimal(str(window))

    # Simple linear trend adjustment across recent window
    if window >= 2:
        slope = (recent[-1] - recent[0]) / Decimal(str(window - 1))
    else:
        slope = Decimal("0")

    points: list[ForecastPoint] = []
    for step in range(1, payload.horizon_periods + 1):
        projected = max(Decimal("0"), avg + (slope * Decimal(str(step)) * Decimal("0.5")))
        points.append(
            ForecastPoint(
                period_index=step,
                forecast_qty=round_qty(projected),
            )
        )

    return ForecastResponse(
        method="DETERMINISTIC_MOVING_AVERAGE_WITH_DAMPED_TREND",
        window_size=window,
        baseline_average=round_qty(avg),
        forecast=points,
        assumptions=[
            f"Computed from trailing {window} historical periods with 0.5 damped linear trend.",
            "Deterministic baseline; intended for planning reference rather than probabilistic ML prediction.",
        ],
    )
