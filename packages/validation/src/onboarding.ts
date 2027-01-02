import { z } from 'zod';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const outletCodeRegex = /^[A-Za-z0-9_-]+$/;
const currencyRegex = /^[A-Z]{3}$/;

export const organizationSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens only.');

export const outletCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(outletCodeRegex, 'Outlet code must be alphanumeric with hyphens or underscores.');

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(currencyRegex, 'Currency must be a 3-letter ISO-4217 code.');

export const createOutletSchema = z.object({
  name: z.string().trim().min(1).max(200),
  code: outletCodeSchema,
  timezone: z.string().trim().min(1).max(64).optional(),
  address: z.string().trim().max(1000).optional(),
  phone: z.string().trim().max(32).optional(),
});

export const updateOutletSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    timezone: z.string().trim().min(1).max(64).nullable().optional(),
    address: z.string().trim().max(1000).nullable().optional(),
    phone: z.string().trim().max(32).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one outlet field must be provided for update.',
  });

export const onboardOrganizationSchema = z.object({
  organization: z.object({
    name: z.string().trim().min(1).max(200),
    slug: organizationSlugSchema,
    timezone: z.string().trim().min(1).max(64).default('UTC'),
    currency: currencyCodeSchema.default('USD'),
  }),
  outlet: createOutletSchema,
  owner: z
    .object({
      fullName: z.string().trim().min(1).max(200).optional(),
      employeeCode: z.string().trim().min(1).max(64).default('OWNER-001'),
      jobTitle: z.string().trim().min(1).max(120).default('Owner'),
    })
    .default({ employeeCode: 'OWNER-001', jobTitle: 'Owner' }),
});

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    currency: currencyCodeSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one organization field must be provided for update.',
  });

export type CreateOutletInput = z.infer<typeof createOutletSchema>;
export type UpdateOutletInput = z.infer<typeof updateOutletSchema>;
export type OnboardOrganizationInput = z.infer<typeof onboardOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
