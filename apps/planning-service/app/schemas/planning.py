from decimal import Decimal
from pydantic import BaseModel, Field


class WorkCenterCapacityInput(BaseModel):
    work_center: str
    available_hours: Decimal = Field(gt=0)
    efficiency_factor: Decimal = Field(default=Decimal("0.90"), gt=0, le=Decimal("1.5"))


class ScheduledWorkOrderInput(BaseModel):
    work_order_id: str
    work_center: str
    planned_qty: Decimal = Field(gt=0)
    planned_minutes_per_unit: Decimal = Field(gt=0)


class CapacityPlanRequest(BaseModel):
    work_centers: list[WorkCenterCapacityInput] = Field(min_length=1)
    work_orders: list[ScheduledWorkOrderInput] = Field(default_factory=list)


class WorkCenterUtilization(BaseModel):
    work_center: str
    available_minutes: Decimal
    required_minutes: Decimal
    utilization_pct: Decimal
    overloaded: bool


class CapacityPlanResponse(BaseModel):
    feasible: bool
    bottleneck_work_centers: list[str]
    work_centers: list[WorkCenterUtilization]
    assumptions: list[str]


class ForecastRequest(BaseModel):
    product_id: str
    historical_demand: list[Decimal] = Field(min_length=2)
    window_size: int = Field(default=4, ge=2, le=24)
    horizon_periods: int = Field(default=3, ge=1, le=12)


class ForecastPoint(BaseModel):
    period_index: int
    forecast_qty: Decimal


class ForecastResponse(BaseModel):
    method: str
    window_size: int
    baseline_average: Decimal
    forecast: list[ForecastPoint]
    assumptions: list[str]
