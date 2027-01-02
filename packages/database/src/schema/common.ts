import { pgEnum, timestamp } from 'drizzle-orm/pg-core';

export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

export const organizationStatusEnum = pgEnum('organization_status', [
  'active',
  'suspended',
  'inactive',
]);

export const outletStatusEnum = pgEnum('outlet_status', ['active', 'inactive', 'closed']);

export const userStatusEnum = pgEnum('user_status', ['active', 'invited', 'suspended', 'disabled']);

export const employeeStatusEnum = pgEnum('employee_status', ['active', 'inactive', 'terminated']);
