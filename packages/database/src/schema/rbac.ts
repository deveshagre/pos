import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { employees } from './identity';
import { organizations, outlets } from './organizations';

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    key: varchar('key', { length: 100 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').default(false).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'roles_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    unique('roles_org_key_unique').on(table.organizationId, table.key),
    // Enables composite foreign keys guaranteeing role belongs to the same organization.
    unique('roles_id_org_unique').on(table.id, table.organizationId),
    index('roles_org_idx').on(table.organizationId),
  ],
);

export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    key: varchar('key', { length: 128 }).notNull(),
    module: varchar('module', { length: 64 }).notNull(),
    action: varchar('action', { length: 64 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').default(true).notNull(),
    ...timestamps,
  },
  (table) => [
    unique('permissions_key_unique').on(table.key),
    unique('permissions_module_action_unique').on(table.module, table.action),
    index('permissions_module_idx').on(table.module),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id').notNull(),
    permissionId: uuid('permission_id').notNull(),
    grantedByEmployeeId: uuid('granted_by_employee_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'role_permissions_role_id_fk',
      columns: [table.roleId],
      foreignColumns: [roles.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'role_permissions_permission_id_fk',
      columns: [table.permissionId],
      foreignColumns: [permissions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'role_permissions_granted_by_fk',
      columns: [table.grantedByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('set null'),
    unique('role_permissions_role_permission_unique').on(table.roleId, table.permissionId),
    index('role_permissions_role_idx').on(table.roleId),
    index('role_permissions_permission_idx').on(table.permissionId),
  ],
);

export const employeeRoles = pgTable(
  'employee_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    roleId: uuid('role_id').notNull(),
    // Null indicates an organization-wide role assignment.
    outletId: uuid('outlet_id'),
    assignedByEmployeeId: uuid('assigned_by_employee_id'),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'employee_roles_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_roles_employee_org_fk',
      columns: [table.employeeId, table.organizationId],
      foreignColumns: [employees.id, employees.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_roles_role_org_fk',
      columns: [table.roleId, table.organizationId],
      foreignColumns: [roles.id, roles.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_roles_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_roles_assigned_by_fk',
      columns: [table.assignedByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('set null'),
    // Partial unique indexes prevent duplicate org-wide (outlet_id IS NULL) and outlet-scoped assignments.
    uniqueIndex('employee_roles_org_wide_unique_idx')
      .on(table.employeeId, table.roleId)
      .where(sql`${table.outletId} IS NULL`),
    uniqueIndex('employee_roles_outlet_unique_idx')
      .on(table.employeeId, table.roleId, table.outletId)
      .where(sql`${table.outletId} IS NOT NULL`),
    index('employee_roles_org_idx').on(table.organizationId),
    index('employee_roles_employee_idx').on(table.employeeId),
    index('employee_roles_role_idx').on(table.roleId),
    index('employee_roles_outlet_idx').on(table.outletId),
  ],
);

export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;
export type Permission = typeof permissions.$inferSelect;
export type NewPermission = typeof permissions.$inferInsert;
export type RolePermission = typeof rolePermissions.$inferSelect;
export type NewRolePermission = typeof rolePermissions.$inferInsert;
export type EmployeeRole = typeof employeeRoles.$inferSelect;
export type NewEmployeeRole = typeof employeeRoles.$inferInsert;
