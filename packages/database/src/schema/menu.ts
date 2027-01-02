import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { organizations, outlets } from './organizations';

export const menus = pgTable(
  'menus',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    description: text('description'),
    isActive: boolean('is_active').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menus_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('restrict'),
    unique('menus_outlet_slug_unique').on(table.outletId, table.slug),
    // Enables composite foreign keys guaranteeing child rows belong to the same org & outlet.
    unique('menus_id_org_outlet_unique').on(table.id, table.organizationId, table.outletId),
    check('menus_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('menus_org_outlet_order_idx').on(
      table.organizationId,
      table.outletId,
      table.displayOrder,
    ),
    index('menus_outlet_active_idx').on(table.outletId, table.isActive),
  ],
);

export const menuCategories = pgTable(
  'menu_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    menuId: uuid('menu_id').notNull(),
    parentCategoryId: uuid('parent_category_id'),
    name: varchar('name', { length: 150 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    isActive: boolean('is_active').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menu_categories_menu_org_outlet_fk',
      columns: [table.menuId, table.organizationId, table.outletId],
      foreignColumns: [menus.id, menus.organizationId, menus.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'menu_categories_parent_menu_fk',
      columns: [table.parentCategoryId, table.menuId],
      foreignColumns: [table.id, table.menuId],
    }).onDelete('restrict'),
    unique('menu_categories_menu_slug_unique').on(table.menuId, table.slug),
    unique('menu_categories_id_menu_unique').on(table.id, table.menuId),
    unique('menu_categories_id_org_outlet_unique').on(
      table.id,
      table.organizationId,
      table.outletId,
    ),
    check('menu_categories_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    check(
      'menu_categories_no_self_parent',
      sql`${table.parentCategoryId} IS NULL OR ${table.parentCategoryId} <> ${table.id}`,
    ),
    index('menu_categories_menu_parent_order_idx').on(
      table.menuId,
      table.parentCategoryId,
      table.displayOrder,
    ),
    index('menu_categories_org_outlet_idx').on(table.organizationId, table.outletId),
  ],
);

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    basePriceMinor: integer('base_price_minor').notNull(),
    currency: varchar('currency', { length: 3 }).default('USD').notNull(),
    taxRateBps: integer('tax_rate_bps').default(0).notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    isSoldOut: boolean('is_sold_out').default(false).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menu_items_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    unique('menu_items_org_slug_unique').on(table.organizationId, table.slug),
    unique('menu_items_id_org_unique').on(table.id, table.organizationId),
    check('menu_items_base_price_non_negative', sql`${table.basePriceMinor} >= 0`),
    check(
      'menu_items_tax_rate_bps_range',
      sql`${table.taxRateBps} >= 0 AND ${table.taxRateBps} <= 10000`,
    ),
    check('menu_items_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('menu_items_org_enabled_idx').on(table.organizationId, table.isEnabled),
    index('menu_items_org_order_idx').on(table.organizationId, table.displayOrder),
  ],
);

export const menuCategoryItems = pgTable(
  'menu_category_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    categoryId: uuid('category_id').notNull(),
    menuItemId: uuid('menu_item_id').notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menu_category_items_category_org_outlet_fk',
      columns: [table.categoryId, table.organizationId, table.outletId],
      foreignColumns: [menuCategories.id, menuCategories.organizationId, menuCategories.outletId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'menu_category_items_item_org_fk',
      columns: [table.menuItemId, table.organizationId],
      foreignColumns: [menuItems.id, menuItems.organizationId],
    }).onDelete('cascade'),
    unique('menu_category_items_cat_item_unique').on(table.categoryId, table.menuItemId),
    check('menu_category_items_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('menu_category_items_cat_order_idx').on(table.categoryId, table.displayOrder),
    index('menu_category_items_item_idx').on(table.menuItemId),
    index('menu_category_items_org_outlet_idx').on(table.organizationId, table.outletId),
  ],
);

export const menuItemVariants = pgTable(
  'menu_item_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    menuItemId: uuid('menu_item_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    sku: varchar('sku', { length: 64 }),
    priceMinor: integer('price_minor').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    isSoldOut: boolean('is_sold_out').default(false).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menu_item_variants_item_org_fk',
      columns: [table.menuItemId, table.organizationId],
      foreignColumns: [menuItems.id, menuItems.organizationId],
    }).onDelete('cascade'),
    unique('menu_item_variants_item_name_unique').on(table.menuItemId, table.name),
    unique('menu_item_variants_id_org_unique').on(table.id, table.organizationId),
    uniqueIndex('menu_item_variants_single_default_idx')
      .on(table.menuItemId)
      .where(sql`${table.isDefault} = true`),
    check('menu_item_variants_price_non_negative', sql`${table.priceMinor} >= 0`),
    check('menu_item_variants_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('menu_item_variants_item_order_idx').on(table.menuItemId, table.displayOrder),
  ],
);

export const modifierGroups = pgTable(
  'modifier_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    minSelect: integer('min_select').default(0).notNull(),
    maxSelect: integer('max_select'),
    isRequired: boolean('is_required').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'modifier_groups_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    unique('modifier_groups_org_name_unique').on(table.organizationId, table.name),
    unique('modifier_groups_id_org_unique').on(table.id, table.organizationId),
    check('modifier_groups_min_select_non_negative', sql`${table.minSelect} >= 0`),
    check(
      'modifier_groups_max_select_gte_min',
      sql`${table.maxSelect} IS NULL OR ${table.maxSelect} >= ${table.minSelect}`,
    ),
    check('modifier_groups_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('modifier_groups_org_order_idx').on(table.organizationId, table.displayOrder),
  ],
);

export const modifiers = pgTable(
  'modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    modifierGroupId: uuid('modifier_group_id').notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    priceMinor: integer('price_minor').default(0).notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    isSoldOut: boolean('is_sold_out').default(false).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'modifiers_group_org_fk',
      columns: [table.modifierGroupId, table.organizationId],
      foreignColumns: [modifierGroups.id, modifierGroups.organizationId],
    }).onDelete('cascade'),
    unique('modifiers_group_name_unique').on(table.modifierGroupId, table.name),
    unique('modifiers_id_org_unique').on(table.id, table.organizationId),
    check('modifiers_price_non_negative', sql`${table.priceMinor} >= 0`),
    check('modifiers_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('modifiers_group_order_idx').on(table.modifierGroupId, table.displayOrder),
  ],
);

export const menuItemModifierGroups = pgTable(
  'menu_item_modifier_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    menuItemId: uuid('menu_item_id').notNull(),
    modifierGroupId: uuid('modifier_group_id').notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'menu_item_modifier_groups_item_org_fk',
      columns: [table.menuItemId, table.organizationId],
      foreignColumns: [menuItems.id, menuItems.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'menu_item_modifier_groups_group_org_fk',
      columns: [table.modifierGroupId, table.organizationId],
      foreignColumns: [modifierGroups.id, modifierGroups.organizationId],
    }).onDelete('cascade'),
    unique('menu_item_modifier_groups_item_group_unique').on(
      table.menuItemId,
      table.modifierGroupId,
    ),
    check('menu_item_modifier_groups_display_order_non_negative', sql`${table.displayOrder} >= 0`),
    index('menu_item_modifier_groups_item_order_idx').on(table.menuItemId, table.displayOrder),
    index('menu_item_modifier_groups_group_idx').on(table.modifierGroupId),
  ],
);

export const menuItemOutletOverrides = pgTable(
  'menu_item_outlet_overrides',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id').notNull(),
    menuItemId: uuid('menu_item_id').notNull(),
    priceMinor: integer('price_minor'),
    isEnabled: boolean('is_enabled'),
    isAvailable: boolean('is_available'),
    isSoldOut: boolean('is_sold_out'),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'menu_item_outlet_overrides_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'menu_item_outlet_overrides_item_org_fk',
      columns: [table.menuItemId, table.organizationId],
      foreignColumns: [menuItems.id, menuItems.organizationId],
    }).onDelete('cascade'),
    unique('menu_item_outlet_overrides_outlet_item_unique').on(table.outletId, table.menuItemId),
    check(
      'menu_item_outlet_overrides_price_non_negative',
      sql`${table.priceMinor} IS NULL OR ${table.priceMinor} >= 0`,
    ),
    index('menu_item_outlet_overrides_org_outlet_idx').on(table.organizationId, table.outletId),
    index('menu_item_outlet_overrides_item_idx').on(table.menuItemId),
  ],
);

export type Menu = typeof menus.$inferSelect;
export type NewMenu = typeof menus.$inferInsert;
export type MenuCategory = typeof menuCategories.$inferSelect;
export type NewMenuCategory = typeof menuCategories.$inferInsert;
export type MenuItem = typeof menuItems.$inferSelect;
export type NewMenuItem = typeof menuItems.$inferInsert;
export type MenuCategoryItem = typeof menuCategoryItems.$inferSelect;
export type MenuItemVariant = typeof menuItemVariants.$inferSelect;
export type ModifierGroup = typeof modifierGroups.$inferSelect;
export type Modifier = typeof modifiers.$inferSelect;
export type MenuItemModifierGroup = typeof menuItemModifierGroups.$inferSelect;
export type MenuItemOutletOverride = typeof menuItemOutletOverrides.$inferSelect;
