from decimal import Decimal
from app.utils.decimal_math import d, round_qty


class UnitConversionError(ValueError):
    pass


def convert_quantity(
    quantity: Decimal,
    from_uom: str,
    to_uom: str,
    conversions: dict[tuple[str, str], Decimal],
) -> Decimal:
    if from_uom == to_uom:
        return round_qty(quantity)

    direct = conversions.get((from_uom, to_uom))
    if direct is not None:
        return round_qty(quantity * d(direct))

    inverse = conversions.get((to_uom, from_uom))
    if inverse is not None and d(inverse) != Decimal("0"):
        return round_qty(quantity / d(inverse))

    raise UnitConversionError(f"No conversion factor configured from {from_uom} to {to_uom}")
