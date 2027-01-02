import {
  boolean,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { employeeStatusEnum, timestamps, userStatusEnum } from './common';
import { organizations, outlets } from './organizations';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: varchar('email', { length: 320 }).notNull(),
    fullName: varchar('full_name', { length: 200 }).notNull(),
    phone: varchar('phone', { length: 32 }),
    passwordHash: text('password_hash'),
    status: userStatusEnum('status').default('invited').notNull(),
    isPlatformAdmin: boolean('is_platform_admin').default(false).notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique('users_email_unique').on(table.email),
    index('users_status_idx').on(table.status),
  ],
);

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    userId: uuid('user_id').notNull(),
    defaultOutletId: uuid('default_outlet_id'),
    employeeCode: varchar('employee_code', { length: 64 }).notNull(),
    jobTitle: varchar('job_title', { length: 120 }),
    pinHash: text('pin_hash'),
    status: employeeStatusEnum('status').default('active').notNull(),
    hiredAt: timestamp('hired_at', { withTimezone: true }),
    terminatedAt: timestamp('terminated_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'employees_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'employees_user_id_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'employees_default_outlet_org_fk',
      columns: [table.defaultOutletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('restrict'),
    unique('employees_org_user_unique').on(table.organizationId, table.userId),
    unique('employees_org_code_unique').on(table.organizationId, table.employeeCode),
    // Enables composite foreign keys guaranteeing employee belongs to the same organization.
    unique('employees_id_org_unique').on(table.id, table.organizationId),
    index('employees_user_idx').on(table.userId),
    index('employees_org_status_idx').on(table.organizationId, table.status),
    index('employees_default_outlet_idx').on(table.defaultOutletId),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
