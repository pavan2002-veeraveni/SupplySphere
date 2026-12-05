import type { Prisma } from '@prisma/client';

/**
 * Executes PostgreSQL row-level pessimistic locking (`SELECT ... FOR UPDATE`)
 * in deterministic `(materialId, warehouseId)` order to prevent deadlocks
 * and concurrent material over-allocation.
 */
export async function lockInventoryRowsForUpdate(
  tx: Prisma.TransactionClient,
  pairs: Array<{ materialId: string; warehouseId: string }>,
): Promise<Array<{ id: string; material_id: string; warehouse_id: string; quantity_on_hand: unknown; quantity_reserved: unknown }>> {
  const sorted = [...pairs].sort((a, b) =>
    `${a.materialId}:${a.warehouseId}`.localeCompare(`${b.materialId}:${b.warehouseId}`),
  );

  const lockedRows: Array<{
    id: string;
    material_id: string;
    warehouse_id: string;
    quantity_on_hand: unknown;
    quantity_reserved: unknown;
  }> = [];

  for (const pair of sorted) {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        material_id: string;
        warehouse_id: string;
        quantity_on_hand: unknown;
        quantity_reserved: unknown;
      }>
    >`
      SELECT id, material_id, warehouse_id, quantity_on_hand, quantity_reserved
      FROM inventory_balances
      WHERE material_id = ${pair.materialId} AND warehouse_id = ${pair.warehouseId}
      ORDER BY id ASC
      FOR UPDATE
    `;
    lockedRows.push(...rows);
  }

  return lockedRows;
}
