import { foreignKey, index, pgTable, text, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { organizationStatusEnum, outletStatusEnum, timestamps } from './common';

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    status: organizationStatusEnum('status').default('active').notNull(),
    timezone: varchar('timezone', { length: 64 }).default('UTC').notNull(),
    currency: varchar('currency', { length: 3 }).default('USD').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('organizations_slug_unique').on(table.slug),
    index('organizations_status_idx').on(table.status),
  ],
);

export const outlets = pgTable(
  'outlets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    code: varchar('code', { length: 64 }).notNull(),
    status: outletStatusEnum('status').default('active').notNull(),
    timezone: varchar('timezone', { length: 64 }),
    address: text('address'),
    phone: varchar('phone', { length: 32 }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'outlets_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    unique('outlets_org_code_unique').on(table.organizationId, table.code),
    // Enables composite foreign keys guaranteeing outlet belongs to the same organization.
    unique('outlets_id_org_unique').on(table.id, table.organizationId),
    index('outlets_org_idx').on(table.organizationId),
    index('outlets_org_status_idx').on(table.organizationId, table.status),
  ],
);

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
export type Outlet = typeof outlets.$inferSelect;
export type NewOutlet = typeof outlets.$inferInsert;
