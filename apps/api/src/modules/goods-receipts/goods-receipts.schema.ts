import { z } from 'zod';

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().min(1),
  warehouseId: z.string().min(1),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        poItemId: z.string().min(1),
        binId: z.string().optional(),
        lotNumber: z.string().min(2),
        acceptedQty: z.number().nonnegative(),
        rejectedQty: z.number().nonnegative().default(0),
        rejectionReason: z.string().optional(),
      }),
    )
    .min(1),
});
