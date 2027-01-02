import { z } from 'zod';

export const employeeStatusSchema = z.enum(['active', 'inactive', 'terminated']);

export const listEmployeesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  status: employeeStatusSchema.optional(),
  outletId: z.string().uuid().optional(),
});

export const inviteEmployeeSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(32).optional(),
  employeeCode: z.string().trim().min(1).max(64),
  jobTitle: z.string().trim().min(1).max(120).optional(),
  defaultOutletId: z.string().uuid().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
  outletId: z.string().uuid().nullable().optional(),
});

export const updateEmployeeStatusSchema = z.object({
  status: employeeStatusSchema,
});

export const assignEmployeeRoleSchema = z.object({
  roleId: z.string().uuid(),
  outletId: z.string().uuid().nullable().optional(),
});

export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;
export type InviteEmployeeInput = z.infer<typeof inviteEmployeeSchema>;
export type UpdateEmployeeStatusInput = z.infer<typeof updateEmployeeStatusSchema>;
export type AssignEmployeeRoleInput = z.infer<typeof assignEmployeeRoleSchema>;
