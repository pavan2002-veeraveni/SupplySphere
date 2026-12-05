import { z } from 'zod';

export const createWorkOrderSchema = z.object({
  plantId: z.string().min(1),
  warehouseId: z.string().min(1),
  productId: z.string().min(1),
  bomVersionId: z.string().min(1),
  plannedQty: z.number().positive(),
  priority: z.number().int().min(1).max(5).default(3),
  scheduledStart: z.string().optional(),
  scheduledEnd: z.string().optional(),
});

export const reserveMaterialsSchema = z.object({
  idempotencyKey: z.string().optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        warehouseId: z.string().min(1),
        quantity: z.number().positive(),
      }),
    )
    .optional(),
});

export const issueMaterialsSchema = z.object({
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        warehouseId: z.string().min(1),
        lotId: z.string().optional(),
        quantity: z.number().positive(),
      }),
    )
    .min(1),
});

export const completeWorkOrderSchema = z.object({
  outputQty: z.number().nonnegative(),
  scrapQty: z.number().nonnegative().default(0),
  binId: z.string().optional(),
  batchNumber: z.string().optional(),
});

export const returnMaterialsSchema = z.object({
  materialId: z.string().min(1),
  warehouseId: z.string().min(1),
  quantity: z.number().positive(),
  reason: z.string().default('Unused material returned from shop floor'),
});

export const createOperationSchema = z.object({
  sequence: z.number().int().positive(),
  operationName: z.string().min(2),
  workCenter: z.string().min(2),
  plannedMinutes: z.number().int().positive(),
});
