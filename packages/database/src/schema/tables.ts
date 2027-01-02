import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { outlets } from './organizations';

export const diningTableStatusEnum = pgEnum('dining_table_status', [
  'available',
  'occupied',
  'reserved',
  'blocked',
]);

export const floors = pgTable(
  'floors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    description: text('description'),
    isActive: boolean('is_active').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'floors_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('restrict'),
    unique('floors_outlet_slug_unique').on(table.outletId, table.slug),
    // Enables composite foreign keys guaranteeing tables belong to the same org & outlet.
    unique('floors_id_org_outlet_unique').on(table.id, table.organizationId, table.outletId),
    check('floors_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('floors_org_outlet_order_idx').on(
      table.organizationId,
      table.outletId,
      table.displayOrder,
    ),
    index('floors_outlet_active_idx').on(table.outletId, table.isActive),
  ],
);

export const diningTables = pgTable(
  'dining_tables',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    floorId: uuid('floor_id').notNull(),
    tableNumber: varchar('table_number', { length: 32 }).notNull(),
    name: varchar('name', { length: 120 }),
    capacity: integer('capacity').notNull(),
    status: diningTableStatusEnum('status').default('available').notNull(),
    description: text('description'),
    qrCodeIdentifier: varchar('qr_code_identifier', { length: 128 }),
    isActive: boolean('is_active').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'dining_tables_floor_org_outlet_fk',
      columns: [table.floorId, table.organizationId, table.outletId],
      foreignColumns: [floors.id, floors.organizationId, floors.outletId],
    }).onDelete('restrict'),
    unique('dining_tables_outlet_number_unique').on(table.outletId, table.tableNumber),
    uniqueIndex('dining_tables_qr_code_unique_idx')
      .on(table.qrCodeIdentifier)
      .where(sql`${table.qrCodeIdentifier} IS NOT NULL`),
    check('dining_tables_capacity_positive', sql`${table.capacity} >= 1`),
    check('dining_tables_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('dining_tables_floor_order_idx').on(table.floorId, table.displayOrder),
    index('dining_tables_org_outlet_status_idx').on(
      table.organizationId,
      table.outletId,
      table.status,
    ),
  ],
);

export type Floor = typeof floors.$inferSelect;
export type NewFloor = typeof floors.$inferInsert;
export type DiningTable = typeof diningTables.$inferSelect;
export type NewDiningTable = typeof diningTables.$inferInsert;
export type DiningTableStatus = (typeof diningTableStatusEnum.enumValues)[number];
