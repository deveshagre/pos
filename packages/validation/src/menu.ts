import { z } from 'zod';
import { currencyCodeSchema } from './onboarding';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const menuSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens only.');

export const itemSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens only.');

export const imageUrlSchema = z
  .string()
  .trim()
  .url('Image URL must be a valid URL.')
  .refine((value) => value.startsWith('http://') || value.startsWith('https://'), {
    message: 'Image URL must use http or https protocol.',
  });

export const priceMinorSchema = z.number().int().min(0).max(1_000_000_000);
export const taxRateBpsSchema = z.number().int().min(0).max(10_000);
export const displayOrderSchema = z.number().int().min(0).max(100_000);

// Menus
export const createMenuSchema = z.object({
  name: z.string().trim().min(1).max(150),
  slug: menuSlugSchema,
  description: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
  displayOrder: displayOrderSchema.default(0),
});

export const updateMenuSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one menu field must be provided for update.',
  });

// Categories & subcategories
export const createMenuCategorySchema = z.object({
  name: z.string().trim().min(1).max(150),
  slug: menuSlugSchema,
  parentCategoryId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(1000).optional(),
  imageUrl: imageUrlSchema.optional(),
  isActive: z.boolean().default(true),
  displayOrder: displayOrderSchema.default(0),
});

export const updateMenuCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    parentCategoryId: z.string().uuid().nullable().optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    imageUrl: imageUrlSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one category field must be provided for update.',
  });

// Variants / sizes
export const createItemVariantSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sku: z.string().trim().min(1).max(64).optional(),
  priceMinor: priceMinorSchema,
  isDefault: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  isSoldOut: z.boolean().default(false),
  displayOrder: displayOrderSchema.default(0),
});

export const updateItemVariantSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sku: z.string().trim().min(1).max(64).nullable().optional(),
    priceMinor: priceMinorSchema.optional(),
    isDefault: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    isSoldOut: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one variant field must be provided for update.',
  });

// Menu items
export const createMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: itemSlugSchema,
  description: z.string().trim().max(2000).optional(),
  imageUrl: imageUrlSchema.optional(),
  basePriceMinor: priceMinorSchema,
  currency: currencyCodeSchema.default('USD'),
  taxRateBps: taxRateBpsSchema.default(0),
  isEnabled: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
  isSoldOut: z.boolean().default(false),
  displayOrder: displayOrderSchema.default(0),
  variants: z.array(createItemVariantSchema).optional(),
  modifierGroupIds: z.array(z.string().uuid()).optional(),
  categoryPlacement: z
    .object({
      outletId: z.string().uuid(),
      categoryId: z.string().uuid(),
      displayOrder: displayOrderSchema.default(0),
    })
    .optional(),
});

export const updateMenuItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    imageUrl: imageUrlSchema.nullable().optional(),
    basePriceMinor: priceMinorSchema.optional(),
    currency: currencyCodeSchema.optional(),
    taxRateBps: taxRateBpsSchema.optional(),
    isEnabled: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    isSoldOut: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one menu item field must be provided for update.',
  });

export const updateItemAvailabilitySchema = z
  .object({
    isEnabled: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    isSoldOut: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one availability flag must be provided.',
  });

export const listMenuItemsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  isEnabled: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  outletId: z.string().uuid().optional(),
});

export const attachItemToCategorySchema = z.object({
  menuItemId: z.string().uuid(),
  displayOrder: displayOrderSchema.default(0),
});

export const upsertOutletItemOverrideSchema = z
  .object({
    priceMinor: priceMinorSchema.nullable().optional(),
    isEnabled: z.boolean().nullable().optional(),
    isAvailable: z.boolean().nullable().optional(),
    isSoldOut: z.boolean().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one outlet override field must be provided.',
  });

// Modifier groups & modifiers
export const createModifierGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    description: z.string().trim().max(1000).optional(),
    minSelect: z.number().int().min(0).max(100).default(0),
    maxSelect: z.number().int().min(0).max(100).nullable().optional(),
    isRequired: z.boolean().default(false),
    isActive: z.boolean().default(true),
    displayOrder: displayOrderSchema.default(0),
  })
  .refine(
    (data) =>
      data.maxSelect === undefined || data.maxSelect === null || data.maxSelect >= data.minSelect,
    { message: 'maxSelect must be greater than or equal to minSelect.' },
  );

export const updateModifierGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    minSelect: z.number().int().min(0).max(100).optional(),
    maxSelect: z.number().int().min(0).max(100).nullable().optional(),
    isRequired: z.boolean().optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one modifier group field must be provided for update.',
  })
  .refine(
    (data) =>
      data.minSelect === undefined ||
      data.maxSelect === undefined ||
      data.maxSelect === null ||
      data.maxSelect >= data.minSelect,
    { message: 'maxSelect must be greater than or equal to minSelect.' },
  );

export const createModifierSchema = z.object({
  name: z.string().trim().min(1).max(150),
  priceMinor: priceMinorSchema.default(0),
  isAvailable: z.boolean().default(true),
  isSoldOut: z.boolean().default(false),
  displayOrder: displayOrderSchema.default(0),
});

export const updateModifierSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    priceMinor: priceMinorSchema.optional(),
    isAvailable: z.boolean().optional(),
    isSoldOut: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one modifier field must be provided for update.',
  });

export const attachModifierGroupSchema = z.object({
  modifierGroupId: z.string().uuid(),
  displayOrder: displayOrderSchema.default(0),
});

// Reordering / display sequence
export const reorderSchema = z
  .object({
    items: z
      .array(
        z.object({
          id: z.string().uuid(),
          displayOrder: displayOrderSchema,
        }),
      )
      .min(1)
      .max(500),
  })
  .refine((data) => new Set(data.items.map((item) => item.id)).size === data.items.length, {
    message: 'Reorder list must not contain duplicate IDs.',
  });

export type CreateMenuInput = z.infer<typeof createMenuSchema>;
export type UpdateMenuInput = z.infer<typeof updateMenuSchema>;
export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;
export type UpdateMenuCategoryInput = z.infer<typeof updateMenuCategorySchema>;
export type CreateItemVariantInput = z.infer<typeof createItemVariantSchema>;
export type UpdateItemVariantInput = z.infer<typeof updateItemVariantSchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;
export type UpdateItemAvailabilityInput = z.infer<typeof updateItemAvailabilitySchema>;
export type ListMenuItemsQuery = z.infer<typeof listMenuItemsQuerySchema>;
export type AttachItemToCategoryInput = z.infer<typeof attachItemToCategorySchema>;
export type UpsertOutletItemOverrideInput = z.infer<typeof upsertOutletItemOverrideSchema>;
export type CreateModifierGroupInput = z.infer<typeof createModifierGroupSchema>;
export type UpdateModifierGroupInput = z.infer<typeof updateModifierGroupSchema>;
export type CreateModifierInput = z.infer<typeof createModifierSchema>;
export type UpdateModifierInput = z.infer<typeof updateModifierSchema>;
export type AttachModifierGroupInput = z.infer<typeof attachModifierGroupSchema>;
export type ReorderInput = z.infer<typeof reorderSchema>;
