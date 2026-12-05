import { z } from 'zod';

export const stockAdjustmentSchema = z.object({
  warehouseId: z.string().min(1),
  materialId: z.string().min(1),
  binId: z.string().optional(),
  lotId: z.string().optional(),
  quantityDelta: z.number().refine((v) => v !== 0, 'Quantity delta cannot be zero'),
  reason: z.string().min(3),
  idempotencyKey: z.string().optional(),
});

export const stockTransferSchema = z.object({
  fromWarehouseId: z.string().min(1),
  toWarehouseId: z.string().min(1),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        fromBinId: z.string().optional(),
        toBinId: z.string().optional(),
        lotId: z.string().optional(),
        quantity: z.number().positive(),
      }),
    )
    .min(1),
});
