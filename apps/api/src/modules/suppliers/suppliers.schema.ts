import { z } from 'zod';

export const createSupplierSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(160),
  category: z.string().min(2),
  taxId: z.string().optional(),
  paymentTerms: z.string().default('NET_30'),
  leadTimeDays: z.number().int().min(0).default(7),
  contacts: z
    .array(
      z.object({
        name: z.string().min(1),
        email: z.string().email(),
        phone: z.string().optional(),
        role: z.string().optional(),
        isPrimary: z.boolean().default(false),
      }),
    )
    .default([]),
  addresses: z
    .array(
      z.object({
        type: z.string().default('HEADQUARTERS'),
        line1: z.string().min(1),
        city: z.string().min(1),
        country: z.string().min(1),
        isPrimary: z.boolean().default(false),
      }),
    )
    .default([]),
});

export const updateSupplierSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().min(2).optional(),
  paymentTerms: z.string().optional(),
  leadTimeDays: z.number().int().min(0).optional(),
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE']).optional(),
});
