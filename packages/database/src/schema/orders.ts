import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { employees, users } from './identity';
import { menuItems, menuItemVariants, modifiers } from './menu';
import { outlets } from './organizations';
import { diningTables } from './tables';

export const orderTypeEnum = pgEnum('order_type', ['dine_in', 'takeaway', 'delivery']);

export const orderStatusEnum = pgEnum('order_status', [
  'draft',
  'placed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled',
]);

export const kotStatusEnum = pgEnum('kot_status', [
  'pending',
  'preparing',
  'ready',
  'served',
  'cancelled',
]);

export const kotItemStatusEnum = pgEnum('kot_item_status', [
  'pending',
  'preparing',
  'ready',
  'served',
  'cancelled',
]);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    tableId: uuid('table_id'),
    orderNumber: varchar('order_number', { length: 32 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    orderType: orderTypeEnum('order_type').notNull(),
    status: orderStatusEnum('status').default('draft').notNull(),
    currency: varchar('currency', { length: 3 }).default('INR').notNull(),
    subtotalMinor: integer('subtotal_minor').default(0).notNull(),
    taxMinor: integer('tax_minor').default(0).notNull(),
    totalMinor: integer('total_minor').default(0).notNull(),
    guestCount: integer('guest_count'),
    notes: text('notes'),
    createdByEmployeeId: uuid('created_by_employee_id').notNull(),
    placedAt: timestamp('placed_at', { withTimezone: true }),
    servedAt: timestamp('served_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledReason: text('cancelled_reason'),
    version: integer('version').default(1).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'orders_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'orders_table_id_fk',
      columns: [table.tableId],
      foreignColumns: [diningTables.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'orders_created_by_employee_fk',
      columns: [table.createdByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('restrict'),
    unique('orders_outlet_order_number_unique').on(table.outletId, table.orderNumber),
    unique('orders_id_org_outlet_unique').on(table.id, table.organizationId, table.outletId),
    uniqueIndex('orders_outlet_idempotency_unique_idx')
      .on(table.outletId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('orders_subtotal_non_negative', sql`${table.subtotalMinor} >= 0`),
    check('orders_tax_non_negative', sql`${table.taxMinor} >= 0`),
    check('orders_total_non_negative', sql`${table.totalMinor} >= 0`),
    check(
      'orders_guest_count_positive',
      sql`${table.guestCount} IS NULL OR ${table.guestCount} >= 1`,
    ),
    check('orders_version_positive', sql`${table.version} >= 1`),
    index('orders_org_outlet_status_idx').on(table.organizationId, table.outletId, table.status),
    index('orders_org_outlet_created_idx').on(
      table.organizationId,
      table.outletId,
      table.createdAt,
    ),
    index('orders_table_status_idx').on(table.tableId, table.status),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    orderId: uuid('order_id').notNull(),
    menuItemId: uuid('menu_item_id'),
    variantId: uuid('variant_id'),
    // Immutable order-time snapshots — menu edits must never alter existing orders.
    itemNameSnapshot: varchar('item_name_snapshot', { length: 200 }).notNull(),
    variantNameSnapshot: varchar('variant_name_snapshot', { length: 120 }),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    modifiersTotalMinor: integer('modifiers_total_minor').default(0).notNull(),
    taxRateBpsSnapshot: integer('tax_rate_bps_snapshot').default(0).notNull(),
    quantity: integer('quantity').notNull(),
    lineSubtotalMinor: integer('line_subtotal_minor').notNull(),
    lineTaxMinor: integer('line_tax_minor').notNull(),
    lineTotalMinor: integer('line_total_minor').notNull(),
    specialInstructions: text('special_instructions'),
    isSentToKitchen: boolean('is_sent_to_kitchen').default(false).notNull(),
    addedByEmployeeId: uuid('added_by_employee_id').notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'order_items_order_org_outlet_fk',
      columns: [table.orderId, table.organizationId, table.outletId],
      foreignColumns: [orders.id, orders.organizationId, orders.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'order_items_menu_item_fk',
      columns: [table.menuItemId],
      foreignColumns: [menuItems.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'order_items_variant_fk',
      columns: [table.variantId],
      foreignColumns: [menuItemVariants.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'order_items_added_by_employee_fk',
      columns: [table.addedByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('restrict'),
    unique('order_items_id_org_outlet_unique').on(table.id, table.organizationId, table.outletId),
    check('order_items_unit_price_non_negative', sql`${table.unitPriceMinor} >= 0`),
    check('order_items_modifiers_total_non_negative', sql`${table.modifiersTotalMinor} >= 0`),
    check('order_items_quantity_positive', sql`${table.quantity} >= 1`),
    check(
      'order_items_tax_rate_bps_range',
      sql`${table.taxRateBpsSnapshot} >= 0 AND ${table.taxRateBpsSnapshot} <= 10000`,
    ),
    check('order_items_line_subtotal_non_negative', sql`${table.lineSubtotalMinor} >= 0`),
    check('order_items_line_tax_non_negative', sql`${table.lineTaxMinor} >= 0`),
    check('order_items_line_total_non_negative', sql`${table.lineTotalMinor} >= 0`),
    index('order_items_order_idx').on(table.orderId),
    index('order_items_order_sent_idx').on(table.orderId, table.isSentToKitchen),
  ],
);

export const orderItemModifiers = pgTable(
  'order_item_modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    orderItemId: uuid('order_item_id').notNull(),
    modifierId: uuid('modifier_id'),
    modifierGroupNameSnapshot: varchar('modifier_group_name_snapshot', { length: 150 }).notNull(),
    modifierNameSnapshot: varchar('modifier_name_snapshot', { length: 150 }).notNull(),
    priceMinorSnapshot: integer('price_minor_snapshot').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_item_modifiers_order_item_fk',
      columns: [table.orderItemId],
      foreignColumns: [orderItems.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'order_item_modifiers_modifier_fk',
      columns: [table.modifierId],
      foreignColumns: [modifiers.id],
    }).onDelete('set null'),
    check('order_item_modifiers_price_non_negative', sql`${table.priceMinorSnapshot} >= 0`),
    index('order_item_modifiers_item_idx').on(table.orderItemId),
  ],
);

export const kitchenOrderTickets = pgTable(
  'kitchen_order_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    orderId: uuid('order_id').notNull(),
    ticketNumber: integer('ticket_number').notNull(),
    label: varchar('label', { length: 64 }),
    status: kotStatusEnum('status').default('pending').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    createdByEmployeeId: uuid('created_by_employee_id').notNull(),
    preparingAt: timestamp('preparing_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    servedAt: timestamp('served_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'kot_order_org_outlet_fk',
      columns: [table.orderId, table.organizationId, table.outletId],
      foreignColumns: [orders.id, orders.organizationId, orders.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'kot_created_by_employee_fk',
      columns: [table.createdByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('restrict'),
    unique('kot_order_ticket_number_unique').on(table.orderId, table.ticketNumber),
    unique('kot_id_org_outlet_unique').on(table.id, table.organizationId, table.outletId),
    uniqueIndex('kot_order_idempotency_unique_idx')
      .on(table.orderId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('kot_ticket_number_positive', sql`${table.ticketNumber} >= 1`),
    index('kot_org_outlet_status_idx').on(table.organizationId, table.outletId, table.status),
    index('kot_order_idx').on(table.orderId),
  ],
);

export const kotItems = pgTable(
  'kot_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    kotId: uuid('kot_id').notNull(),
    orderItemId: uuid('order_item_id').notNull(),
    quantity: integer('quantity').notNull(),
    status: kotItemStatusEnum('status').default('pending').notNull(),
    notes: text('notes'),
    preparingAt: timestamp('preparing_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    servedAt: timestamp('served_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    updatedByEmployeeId: uuid('updated_by_employee_id'),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'kot_items_kot_org_outlet_fk',
      columns: [table.kotId, table.organizationId, table.outletId],
      foreignColumns: [
        kitchenOrderTickets.id,
        kitchenOrderTickets.organizationId,
        kitchenOrderTickets.outletId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'kot_items_order_item_org_outlet_fk',
      columns: [table.orderItemId, table.organizationId, table.outletId],
      foreignColumns: [orderItems.id, orderItems.organizationId, orderItems.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'kot_items_updated_by_employee_fk',
      columns: [table.updatedByEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('set null'),
    // Database-level guarantee: an order item can never appear on more than one KOT.
    unique('kot_items_unique_order_item').on(table.orderItemId),
    check('kot_items_quantity_positive', sql`${table.quantity} >= 1`),
    index('kot_items_kot_idx').on(table.kotId),
    index('kot_items_org_outlet_status_idx').on(table.organizationId, table.outletId, table.status),
  ],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    orderId: uuid('order_id').notNull(),
    kotId: uuid('kot_id'),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    actorEmployeeId: uuid('actor_employee_id'),
    actorUserId: uuid('actor_user_id'),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_events_order_org_outlet_fk',
      columns: [table.orderId, table.organizationId, table.outletId],
      foreignColumns: [orders.id, orders.organizationId, orders.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'order_events_kot_fk',
      columns: [table.kotId],
      foreignColumns: [kitchenOrderTickets.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'order_events_actor_employee_fk',
      columns: [table.actorEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'order_events_actor_user_fk',
      columns: [table.actorUserId],
      foreignColumns: [users.id],
    }).onDelete('set null'),
    index('order_events_order_created_idx').on(table.orderId, table.createdAt),
    index('order_events_org_outlet_created_idx').on(
      table.organizationId,
      table.outletId,
      table.createdAt,
    ),
  ],
);

export type OrderType = (typeof orderTypeEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type KotStatus = (typeof kotStatusEnum.enumValues)[number];
export type KotItemStatus = (typeof kotItemStatusEnum.enumValues)[number];
