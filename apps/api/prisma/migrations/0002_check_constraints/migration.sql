-- Enforce non-negative inventory, bounded reservations, and positive quantities at the PostgreSQL layer
ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "chk_inv_bal_non_negative"
  CHECK ("quantity_on_hand" >= 0 AND "quantity_reserved" >= 0 AND "quantity_reserved" <= "quantity_on_hand");

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "chk_po_item_qty_positive"
  CHECK ("ordered_qty" > 0 AND "received_qty" >= 0 AND "rejected_qty" >= 0);

ALTER TABLE "work_orders"
  ADD CONSTRAINT "chk_wo_qty_positive"
  CHECK ("planned_qty" > 0 AND "produced_qty" >= 0 AND "scrap_qty" >= 0);

ALTER TABLE "inventory_ledger"
  ADD CONSTRAINT "chk_ledger_qty_positive"
  CHECK ("quantity" > 0);
