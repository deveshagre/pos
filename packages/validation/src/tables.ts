import { z } from 'zod';
import { displayOrderSchema } from './menu';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const tableNumberRegex = /^[A-Za-z0-9_-]+$/;
const qrIdentifierRegex = /^[A-Za-z0-9_-]+$/;

export const diningTableStatusSchema = z.enum(['available', 'occupied', 'reserved', 'blocked']);

export const floorSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens only.');

export const tableNumberSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(tableNumberRegex, 'Table number must be alphanumeric with hyphens or underscores.');

export const qrCodeIdentifierSchema = z
  .string()
  .trim()
  .min(3)
  .max(128)
  .regex(qrIdentifierRegex, 'QR code identifier must be alphanumeric with hyphens or underscores.');

export const createFloorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: floorSlugSchema,
  description: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
  displayOrder: displayOrderSchema.default(0),
});

export const updateFloorSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one floor field must be provided for update.',
  });

export const listFloorsQuerySchema = z.object({
  includeTables: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(true),
});

export const createDiningTableSchema = z.object({
  floorId: z.string().uuid(),
  tableNumber: tableNumberSchema,
  name: z.string().trim().min(1).max(120).optional(),
  capacity: z.number().int().min(1).max(100),
  status: diningTableStatusSchema.default('available'),
  description: z.string().trim().max(1000).optional(),
  qrCodeIdentifier: qrCodeIdentifierSchema.optional(),
  isActive: z.boolean().default(true),
  displayOrder: displayOrderSchema.default(0),
});

export const updateDiningTableSchema = z
  .object({
    floorId: z.string().uuid().optional(),
    tableNumber: tableNumberSchema.optional(),
    name: z.string().trim().min(1).max(120).nullable().optional(),
    capacity: z.number().int().min(1).max(100).optional(),
    status: diningTableStatusSchema.optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    qrCodeIdentifier: qrCodeIdentifierSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one table field must be provided for update.',
  });

export const updateDiningTableStatusSchema = z.object({
  status: diningTableStatusSchema,
});

export const listDiningTablesQuerySchema = z.object({
  floorId: z.string().uuid().optional(),
  status: diningTableStatusSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type DiningTableStatusInput = z.infer<typeof diningTableStatusSchema>;
export type CreateFloorInput = z.infer<typeof createFloorSchema>;
export type UpdateFloorInput = z.infer<typeof updateFloorSchema>;
export type ListFloorsQuery = z.infer<typeof listFloorsQuerySchema>;
export type CreateDiningTableInput = z.infer<typeof createDiningTableSchema>;
export type UpdateDiningTableInput = z.infer<typeof updateDiningTableSchema>;
export type UpdateDiningTableStatusInput = z.infer<typeof updateDiningTableStatusSchema>;
export type ListDiningTablesQuery = z.infer<typeof listDiningTablesQuerySchema>;
