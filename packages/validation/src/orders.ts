import { z } from 'zod';

export const orderTypeSchema = z.enum(['dine_in', 'takeaway', 'delivery']);

export const orderStatusSchema = z.enum([
  'draft',
  'placed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled',
]);

export const kotItemStatusSchema = z.enum(['pending', 'preparing', 'ready', 'served', 'cancelled']);

export const orderItemInputSchema = z.object({
  menuItemId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  modifierIds: z.array(z.string().uuid()).optional(),
  quantity: z.number().int().min(1).max(999),
  specialInstructions: z.string().trim().max(500).optional(),
});

export const createOrderSchema = z.object({
  orderType: orderTypeSchema,
  tableId: z.string().uuid().optional(),
  guestCount: z.number().int().min(1).max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  placeImmediately: z.boolean().default(false),
  generateKot: z.boolean().default(false),
  items: z.array(orderItemInputSchema).max(200).default([]),
});

export const updateOrderItemSchema = z
  .object({
    quantity: z.number().int().min(1).max(999).optional(),
    specialInstructions: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one order item field must be provided for update.',
  });

export const updateOrderStatusSchema = z.object({
  status: orderStatusSchema,
  cancelledReason: z.string().trim().max(500).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export const generateKotSchema = z.object({
  orderItemIds: z.array(z.string().uuid()).min(1).optional(),
  label: z.string().trim().min(1).max(64).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const updateKotItemStatusSchema = z.object({
  status: kotItemStatusSchema,
  notes: z.string().trim().max(500).optional(),
});

export const listOrdersQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  orderType: orderTypeSchema.optional(),
  tableId: z.string().uuid().optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderItemInput = z.infer<typeof orderItemInputSchema>;
export type UpdateOrderItemInput = z.infer<typeof updateOrderItemSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type GenerateKotInput = z.infer<typeof generateKotSchema>;
export type UpdateKotItemStatusInput = z.infer<typeof updateKotItemStatusSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
