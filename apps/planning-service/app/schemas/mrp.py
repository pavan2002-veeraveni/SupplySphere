from datetime import date
from decimal import Decimal
from pydantic import BaseModel, Field


class UnitConversionInput(BaseModel):
    from_uom: str
    to_uom: str
    factor: Decimal = Field(gt=0)


class BomComponentInput(BaseModel):
    material_id: str
    uom: str
    quantity_per_unit: Decimal = Field(gt=0)
    scrap_factor: Decimal = Field(default=Decimal("0"), ge=0, lt=1)


class BomDefinitionInput(BaseModel):
    product_id: str
    product_material_id: str | None = None
    bom_version_id: str
    version_number: int = Field(ge=1)
    is_approved: bool = True
    components: list[BomComponentInput] = Field(min_length=1)


class MaterialStockInput(BaseModel):
    material_id: str
    sku: str
    name: str
    uom: str
    on_hand_qty: Decimal = Field(ge=0)
    reserved_qty: Decimal = Field(default=Decimal("0"), ge=0)
    incoming_po_qty: Decimal = Field(default=Decimal("0"), ge=0)
    safety_stock: Decimal = Field(default=Decimal("0"), ge=0)
    reorder_point: Decimal = Field(default=Decimal("0"), ge=0)
    min_order_qty: Decimal = Field(default=Decimal("0"), ge=0)
    lead_time_days: int = Field(default=7, ge=0)
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)
    produced_by_product_id: str | None = None


class ProductionDemandInput(BaseModel):
    product_id: str
    bom_version_id: str | None = None
    quantity: Decimal = Field(gt=0)


class MrpCalculateRequest(BaseModel):
    planning_date: date | None = None
    demands: list[ProductionDemandInput] = Field(min_length=1)
    bom_definitions: list[BomDefinitionInput] = Field(min_length=1)
    materials: list[MaterialStockInput] = Field(min_length=1)
    unit_conversions: list[UnitConversionInput] = Field(default_factory=list)


class MrpMaterialRequirement(BaseModel):
    material_id: str
    sku: str
    material_name: str
    uom: str
    gross_requirement: Decimal
    on_hand_qty: Decimal
    reserved_qty: Decimal
    available_qty: Decimal
    incoming_po_qty: Decimal
    safety_stock: Decimal
    reorder_point: Decimal
    net_requirement: Decimal
    below_reorder_point: bool
    demand_sources: list[str]


class PlannedPurchaseRecommendation(BaseModel):
    material_id: str
    sku: str
    material_name: str
    recommended_qty: Decimal
    uom: str
    estimated_cost: Decimal
    lead_time_days: int
    recommended_order_date: date
    expected_delivery_date: date
    rationale: str


class MrpCalculateResponse(BaseModel):
    planning_date: date
    requirements: list[MrpMaterialRequirement]
    recommendations: list[PlannedPurchaseRecommendation]
    assumptions: list[str]
