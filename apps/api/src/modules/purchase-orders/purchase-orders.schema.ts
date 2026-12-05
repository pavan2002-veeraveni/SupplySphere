import { z } from 'zod';

export const createPurchaseOrderSchema = z.object({
  plantId: z.string().min(1),
  supplierId: z.string().min(1),
  currency: z.string().length(3).default('USD'),
  expectedDate: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        uomId: z.string().min(1),
        orderedQty: z.number().positive(),
        unitPrice: z.number().nonnegative(),
      }),
    )
    .min(1),
});

export const updatePurchaseOrderSchema = z.object({
  expectedDate: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        uomId: z.string().min(1),
        orderedQty: z.number().positive(),
        unitPrice: z.number().nonnegative(),
      }),
    )
    .min(1)
    .optional(),
});

export const approvePurchaseOrderSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']).default('APPROVED'),
  comments: z.string().optional(),
});

export const createRequisitionSchema = z.object({
  plantId: z.string().min(1),
  neededByDate: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        quantity: z.number().positive(),
        estimatedUnitPrice: z.number().nonnegative(),
      }),
    )
    .min(1),
});
