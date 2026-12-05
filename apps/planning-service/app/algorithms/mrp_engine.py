from datetime import date, timedelta
from decimal import Decimal
from app.schemas.mrp import (
    BomDefinitionInput,
    MrpCalculateRequest,
    MrpCalculateResponse,
    MrpMaterialRequirement,
    PlannedPurchaseRecommendation,
)
from app.algorithms.unit_converter import convert_quantity
from app.utils.decimal_math import d, round_money, round_qty


def run_mrp_explosion(payload: MrpCalculateRequest) -> MrpCalculateResponse:
    """
    Deterministic multi-level BOM explosion & gross-to-net MRP calculator.
    Recursively explodes sub-assembly BOMs down to leaf raw materials while guarding against cycles.
    Never modifies database records; returns transparent calculation breakdown.
    """
    conversions: dict[tuple[str, str], Decimal] = {
        (c.from_uom, c.to_uom): d(c.factor) for c in payload.unit_conversions
    }
    bom_map = {
        (b.product_id, b.bom_version_id): b
        for b in payload.bom_definitions
        if b.is_approved
    }
    latest_approved_by_product: dict[str, BomDefinitionInput] = {}
    product_by_material: dict[str, str] = {}

    for b in payload.bom_definitions:
        if b.is_approved:
            existing = latest_approved_by_product.get(b.product_id)
            if existing is None or b.version_number > existing.version_number:
                latest_approved_by_product[b.product_id] = b
            if b.product_material_id:
                product_by_material[b.product_material_id] = b.product_id

    materials_by_id = {m.material_id: m for m in payload.materials}
    for m in payload.materials:
        if m.produced_by_product_id:
            product_by_material[m.material_id] = m.produced_by_product_id

    gross_by_material: dict[str, Decimal] = {}
    demand_sources: dict[str, list[str]] = {}

    def explode_product(
        product_id: str,
        bom_version_id: str | None,
        demand_qty: Decimal,
        lineage: set[str],
        source_label: str,
    ) -> None:
        if product_id in lineage:
            raise ValueError(f"Circular BOM dependency detected involving product {product_id}")

        bom = (
            bom_map.get((product_id, bom_version_id))
            if bom_version_id
            else latest_approved_by_product.get(product_id)
        )
        if bom is None:
            raise ValueError(f"No approved BOM version found for product {product_id}")

        next_lineage = lineage | {product_id}
        for comp in bom.components:
            mat = materials_by_id.get(comp.material_id)
            if mat is None:
                raise ValueError(f"BOM component material {comp.material_id} missing from materials catalog")

            raw_qty = demand_qty * d(comp.quantity_per_unit) * (Decimal("1") + d(comp.scrap_factor))
            converted_qty = convert_quantity(raw_qty, comp.uom, mat.uom, conversions)
            gross_by_material[mat.material_id] = gross_by_material.get(mat.material_id, Decimal("0")) + converted_qty
            demand_sources.setdefault(mat.material_id, []).append(
                f"{source_label} -> {product_id} (BOM v{bom.version_number}, qty={demand_qty})"
            )

            # Recursive explosion if component is a semi-finished sub-assembly with an approved BOM
            sub_product_id = product_by_material.get(mat.material_id)
            if sub_product_id and sub_product_id in latest_approved_by_product:
                sub_avail = max(Decimal("0"), d(mat.on_hand_qty) - d(mat.reserved_qty))
                sub_net_to_build = max(Decimal("0"), converted_qty - sub_avail)
                if sub_net_to_build > 0:
                    explode_product(
                        sub_product_id,
                        None,
                        sub_net_to_build,
                        next_lineage,
                        f"{source_label}/{mat.sku}",
                    )

    for demand in payload.demands:
        explode_product(
            demand.product_id,
            demand.bom_version_id,
            d(demand.quantity),
            set(),
            f"Demand({demand.product_id})",
        )

    requirements: list[MrpMaterialRequirement] = []
    recommendations: list[PlannedPurchaseRecommendation] = []
    today = payload.planning_date or date.today()

    for mat_id, mat in materials_by_id.items():
        gross = round_qty(gross_by_material.get(mat_id, Decimal("0")))
        on_hand = round_qty(d(mat.on_hand_qty))
        reserved = round_qty(d(mat.reserved_qty))
        available = round_qty(max(Decimal("0"), on_hand - reserved))
        safety = round_qty(d(mat.safety_stock))
        reorder_pt = round_qty(d(mat.reorder_point))
        incoming = round_qty(d(mat.incoming_po_qty))

        projected_available = available + incoming
        shortfall_for_demand = max(Decimal("0"), gross - projected_available)
        post_demand_balance = projected_available - gross
        safety_topup = (
            max(Decimal("0"), safety - max(Decimal("0"), post_demand_balance))
            if (gross > 0 or projected_available < reorder_pt)
            else Decimal("0")
        )
        net_req = round_qty(shortfall_for_demand + safety_topup)

        below_reorder = post_demand_balance <= reorder_pt
        requirements.append(
            MrpMaterialRequirement(
                material_id=mat.material_id,
                sku=mat.sku,
                material_name=mat.name,
                uom=mat.uom,
                gross_requirement=gross,
                on_hand_qty=on_hand,
                reserved_qty=reserved,
                available_qty=available,
                incoming_po_qty=incoming,
                safety_stock=safety,
                reorder_point=reorder_pt,
                net_requirement=net_req,
                below_reorder_point=below_reorder,
                demand_sources=demand_sources.get(mat_id, []),
            )
        )

        # Do not generate purchase recommendations for internally manufactured sub-assemblies
        is_manufactured_subassembly = mat.material_id in product_by_material and product_by_material[mat.material_id] in latest_approved_by_product
        if not is_manufactured_subassembly and (net_req > 0 or below_reorder):
            order_qty = (
                max(net_req, d(mat.min_order_qty))
                if net_req > 0
                else max(d(mat.min_order_qty), reorder_pt - post_demand_balance)
            )
            order_qty = round_qty(order_qty)
            if order_qty > 0:
                recommended_order_date = today
                expected_delivery = today + timedelta(days=mat.lead_time_days)
                recommendations.append(
                    PlannedPurchaseRecommendation(
                        material_id=mat.material_id,
                        sku=mat.sku,
                        material_name=mat.name,
                        recommended_qty=order_qty,
                        uom=mat.uom,
                        estimated_cost=round_money(order_qty * d(mat.unit_cost)),
                        lead_time_days=mat.lead_time_days,
                        recommended_order_date=recommended_order_date,
                        expected_delivery_date=expected_delivery,
                        rationale=(
                            f"Net requirement {net_req} {mat.uom}; projected post-demand stock "
                            f"{round_qty(post_demand_balance)} vs reorder point {reorder_pt} and safety stock {safety}."
                        ),
                    )
                )

    return MrpCalculateResponse(
        planning_date=today,
        requirements=requirements,
        recommendations=recommendations,
        assumptions=[
            "Only APPROVED BOM versions are exploded (supports multi-level recursive sub-assemblies).",
            "Available stock = max(0, on_hand - reserved).",
            "Net requirements account for incoming open purchase order quantities and safety stock.",
            "Recommendations are advisory only and never auto-create or auto-approve purchase orders.",
        ],
    )
