# SupplySphere — MRP Algorithm Specification

Implemented in `apps/planning-service/app/algorithms/mrp_engine.py` using exact Python `Decimal` math.

## 1. Calculation Steps
1. **Approved BOM Selection:** Resolve either the explicitly requested approved `bom_version_id` or the highest `version_number` with `is_approved=True`. Unapproved/archived BOMs are excluded.
2. **BOM Explosion & Scrap Adjustment:**
   $$\text{Component Gross} = \text{DemandQty} \times \text{QtyPerUnit} \times (1 + \text{ScrapFactor})$$
3. **Unit Conversion:** Convert component UOM into material stockkeeping UOM via `unit_converter.py` (`UnitConversionError` raised on missing conversion).
4. **Available & Projected Balance:**
   $$\text{Available} = \max(0, \text{OnHand} - \text{Reserved})$$
   $$\text{ProjectedAvailable} = \text{Available} + \text{IncomingPO}$$
   $$\text{PostDemandBalance} = \text{ProjectedAvailable} - \text{GrossRequirement}$$
5. **Net Requirement:**
   $$\text{NetRequirement} = \max(0, \text{GrossRequirement} - \text{ProjectedAvailable}) + \text{SafetyTopup}$$
6. **Advisory Recommendations:** If `NetRequirement > 0` or `PostDemandBalance <= ReorderPoint`, emit an advisory `PlannedPurchaseRecommendation` with `expected_delivery_date = planning_date + lead_time_days`. Recommendations never auto-create or auto-approve POs.
