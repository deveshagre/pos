import { z } from 'zod';

export const entityIdSchema = z.string().min(1);

export const orderTypeSchema = z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'KIOSK']);

export const paymentMethodSchema = z.enum(['CASH', 'CARD', 'UPI', 'WALLET', 'OTHER']);

export const moneySchema = z.object({
  amountMinor: z.number().int(),
  currency: z.string().length(3),
});

export const paginationSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

export * from './onboarding';
export * from './admin';
export * from './menu';
export * from './tables';
export * from './orders';
