import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, ilike, inArray, or, schema } from '@pos/database';
import type {
  AttachItemToCategoryInput,
  AttachModifierGroupInput,
  CreateItemVariantInput,
  CreateMenuCategoryInput,
  CreateMenuInput,
  CreateMenuItemInput,
  CreateModifierGroupInput,
  CreateModifierInput,
  ListMenuItemsQuery,
  ReorderInput,
  UpdateItemAvailabilityInput,
  UpdateItemVariantInput,
  UpdateMenuCategoryInput,
  UpdateMenuInput,
  UpdateMenuItemInput,
  UpdateModifierGroupInput,
  UpdateModifierInput,
  UpsertOutletItemOverrideInput,
} from '@pos/validation';
import { DatabaseService } from '../database/database.service';
import type {
  ActorContext,
  EffectiveItemState,
  ItemVariantSummary,
  MenuCategoryNode,
  MenuDetail,
  MenuItemDetail,
  MenuItemSummary,
  MenuSummary,
  ModifierGroupSummary,
  ModifierSummary,
  OutletActorContext,
  OutletOverrideSummary,
} from './menu.types';

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23505' || pgErr.cause?.code === '23505';
}

function isCheckViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23514' || pgErr.cause?.code === '23514';
}

function computeEffective(
  item: { basePriceMinor: number; isEnabled: boolean; isAvailable: boolean; isSoldOut: boolean },
  override?: OutletOverrideSummary,
): EffectiveItemState {
  if (!override) {
    return {
      priceMinor: item.basePriceMinor,
      isEnabled: item.isEnabled,
      isAvailable: item.isAvailable,
      isSoldOut: item.isSoldOut,
      hasOutletOverride: false,
    };
  }
  return {
    priceMinor: override.priceMinor ?? item.basePriceMinor,
    isEnabled: override.isEnabled ?? item.isEnabled,
    isAvailable: override.isAvailable ?? item.isAvailable,
    isSoldOut: override.isSoldOut ?? item.isSoldOut,
    hasOutletOverride: true,
  };
}

@Injectable()
export class DrizzleMenuRepository {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  // ---- Menus ----

  listMenus(organizationId: string, outletId: string): Promise<MenuSummary[]> {
    return this.databaseService.db
      .select({
        id: schema.menus.id,
        organizationId: schema.menus.organizationId,
        outletId: schema.menus.outletId,
        name: schema.menus.name,
        slug: schema.menus.slug,
        description: schema.menus.description,
        isActive: schema.menus.isActive,
        displayOrder: schema.menus.displayOrder,
      })
      .from(schema.menus)
      .where(
        and(eq(schema.menus.organizationId, organizationId), eq(schema.menus.outletId, outletId)),
      )
      .orderBy(asc(schema.menus.displayOrder), asc(schema.menus.name));
  }

  async getMenuDetail(
    organizationId: string,
    outletId: string,
    menuId: string,
  ): Promise<MenuDetail> {
    const [menu] = await this.databaseService.db
      .select({
        id: schema.menus.id,
        organizationId: schema.menus.organizationId,
        outletId: schema.menus.outletId,
        name: schema.menus.name,
        slug: schema.menus.slug,
        description: schema.menus.description,
        isActive: schema.menus.isActive,
        displayOrder: schema.menus.displayOrder,
      })
      .from(schema.menus)
      .where(
        and(
          eq(schema.menus.id, menuId),
          eq(schema.menus.organizationId, organizationId),
          eq(schema.menus.outletId, outletId),
        ),
      )
      .limit(1);

    if (!menu) {
      throw new NotFoundException('Menu not found.');
    }

    const categoryRows = await this.databaseService.db
      .select({
        id: schema.menuCategories.id,
        menuId: schema.menuCategories.menuId,
        parentCategoryId: schema.menuCategories.parentCategoryId,
        name: schema.menuCategories.name,
        slug: schema.menuCategories.slug,
        description: schema.menuCategories.description,
        imageUrl: schema.menuCategories.imageUrl,
        isActive: schema.menuCategories.isActive,
        displayOrder: schema.menuCategories.displayOrder,
      })
      .from(schema.menuCategories)
      .where(
        and(
          eq(schema.menuCategories.menuId, menuId),
          eq(schema.menuCategories.organizationId, organizationId),
          eq(schema.menuCategories.outletId, outletId),
        ),
      )
      .orderBy(asc(schema.menuCategories.displayOrder), asc(schema.menuCategories.name));

    const categoryIds = categoryRows.map((c) => c.id);
    const placements =
      categoryIds.length === 0
        ? []
        : await this.databaseService.db
            .select({
              categoryId: schema.menuCategoryItems.categoryId,
              placementDisplayOrder: schema.menuCategoryItems.displayOrder,
              id: schema.menuItems.id,
              organizationId: schema.menuItems.organizationId,
              name: schema.menuItems.name,
              slug: schema.menuItems.slug,
              description: schema.menuItems.description,
              imageUrl: schema.menuItems.imageUrl,
              basePriceMinor: schema.menuItems.basePriceMinor,
              currency: schema.menuItems.currency,
              taxRateBps: schema.menuItems.taxRateBps,
              isEnabled: schema.menuItems.isEnabled,
              isAvailable: schema.menuItems.isAvailable,
              isSoldOut: schema.menuItems.isSoldOut,
              displayOrder: schema.menuItems.displayOrder,
            })
            .from(schema.menuCategoryItems)
            .innerJoin(
              schema.menuItems,
              and(
                eq(schema.menuItems.id, schema.menuCategoryItems.menuItemId),
                eq(schema.menuItems.organizationId, organizationId),
              ),
            )
            .where(
              and(
                eq(schema.menuCategoryItems.organizationId, organizationId),
                eq(schema.menuCategoryItems.outletId, outletId),
                inArray(schema.menuCategoryItems.categoryId, categoryIds),
              ),
            )
            .orderBy(asc(schema.menuCategoryItems.displayOrder), asc(schema.menuItems.name));

    const itemIds = [...new Set(placements.map((p) => p.id))];

    const [variantsByItem, modifierGroupsByItem, overridesByItem] =
      itemIds.length === 0
        ? [
            new Map<string, ItemVariantSummary[]>(),
            new Map<string, (ModifierGroupSummary & { linkDisplayOrder: number })[]>(),
            new Map<string, OutletOverrideSummary>(),
          ]
        : await Promise.all([
            this.loadVariantsByItem(organizationId, itemIds),
            this.loadModifierGroupsByItem(organizationId, itemIds),
            this.loadOutletOverridesByItem(organizationId, outletId, itemIds),
          ]);

    const nodeMap = new Map<string, MenuCategoryNode>();
    for (const cat of categoryRows) {
      nodeMap.set(cat.id, {
        ...cat,
        items: [],
        subcategories: [],
      });
    }

    for (const p of placements) {
      const node = nodeMap.get(p.categoryId);
      if (!node) continue;
      const override = overridesByItem.get(p.id);
      node.items.push({
        id: p.id,
        organizationId: p.organizationId,
        name: p.name,
        slug: p.slug,
        description: p.description,
        imageUrl: p.imageUrl,
        basePriceMinor: p.basePriceMinor,
        currency: p.currency,
        taxRateBps: p.taxRateBps,
        isEnabled: p.isEnabled,
        isAvailable: p.isAvailable,
        isSoldOut: p.isSoldOut,
        displayOrder: p.displayOrder,
        effective: computeEffective(p, override),
        placementDisplayOrder: p.placementDisplayOrder,
        variants: variantsByItem.get(p.id) ?? [],
        modifierGroups: modifierGroupsByItem.get(p.id) ?? [],
      });
    }

    const roots: MenuCategoryNode[] = [];
    for (const cat of categoryRows) {
      const node = nodeMap.get(cat.id)!;
      if (cat.parentCategoryId && nodeMap.has(cat.parentCategoryId)) {
        nodeMap.get(cat.parentCategoryId)!.subcategories.push(node);
      } else {
        roots.push(node);
      }
    }

    return {
      ...menu,
      categories: roots,
    };
  }

  async createMenu(actor: OutletActorContext, input: CreateMenuInput): Promise<MenuSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [menu] = await tx
          .insert(schema.menus)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            isActive: input.isActive,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.menus.id,
            organizationId: schema.menus.organizationId,
            outletId: schema.menus.outletId,
            name: schema.menus.name,
            slug: schema.menus.slug,
            description: schema.menus.description,
            isActive: schema.menus.isActive,
            displayOrder: schema.menus.displayOrder,
          });

        if (!menu) throw new Error('Failed to create menu.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu.created',
          entityType: 'menu',
          entityId: menu.id,
          metadata: { slug: menu.slug, name: menu.name },
        });

        return menu;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          `Menu with slug "${input.slug}" already exists in this outlet.`,
        );
      }
      throw err;
    }
  }

  async updateMenu(
    actor: OutletActorContext,
    menuId: string,
    input: UpdateMenuInput,
  ): Promise<MenuSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.menus)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.menus.id, menuId),
            eq(schema.menus.organizationId, actor.organizationId),
            eq(schema.menus.outletId, actor.outletId),
          ),
        )
        .returning({
          id: schema.menus.id,
          organizationId: schema.menus.organizationId,
          outletId: schema.menus.outletId,
          name: schema.menus.name,
          slug: schema.menus.slug,
          description: schema.menus.description,
          isActive: schema.menus.isActive,
          displayOrder: schema.menus.displayOrder,
        });

      if (!updated) throw new NotFoundException('Menu not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu.updated',
        entityType: 'menu',
        entityId: menuId,
        metadata: { updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }

  async deleteMenu(
    actor: OutletActorContext,
    menuId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.menus)
        .where(
          and(
            eq(schema.menus.id, menuId),
            eq(schema.menus.organizationId, actor.organizationId),
            eq(schema.menus.outletId, actor.outletId),
          ),
        )
        .returning({ id: schema.menus.id, slug: schema.menus.slug });

      if (!deleted) throw new NotFoundException('Menu not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu.deleted',
        entityType: 'menu',
        entityId: menuId,
        metadata: { slug: deleted.slug },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  async reorderMenus(actor: OutletActorContext, input: ReorderInput): Promise<{ updated: number }> {
    return this.databaseService.db.transaction(async (tx) => {
      const ids = input.items.map((i) => i.id);
      const existing = await tx
        .select({ id: schema.menus.id })
        .from(schema.menus)
        .where(
          and(
            eq(schema.menus.organizationId, actor.organizationId),
            eq(schema.menus.outletId, actor.outletId),
            inArray(schema.menus.id, ids),
          ),
        );

      if (existing.length !== ids.length) {
        throw new NotFoundException('One or more menus were not found in this outlet.');
      }

      for (const item of input.items) {
        await tx
          .update(schema.menus)
          .set({ displayOrder: item.displayOrder, updatedAt: new Date() })
          .where(
            and(
              eq(schema.menus.id, item.id),
              eq(schema.menus.organizationId, actor.organizationId),
              eq(schema.menus.outletId, actor.outletId),
            ),
          );
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menus.reordered',
        entityType: 'menu',
        metadata: { count: input.items.length },
      });

      return { updated: input.items.length };
    });
  }

  // ---- Categories & Subcategories ----

  async createCategory(actor: OutletActorContext, menuId: string, input: CreateMenuCategoryInput) {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [menu] = await tx
          .select({ id: schema.menus.id })
          .from(schema.menus)
          .where(
            and(
              eq(schema.menus.id, menuId),
              eq(schema.menus.organizationId, actor.organizationId),
              eq(schema.menus.outletId, actor.outletId),
            ),
          )
          .limit(1);

        if (!menu) throw new NotFoundException('Menu not found.');

        if (input.parentCategoryId) {
          const [parent] = await tx
            .select({ id: schema.menuCategories.id })
            .from(schema.menuCategories)
            .where(
              and(
                eq(schema.menuCategories.id, input.parentCategoryId),
                eq(schema.menuCategories.menuId, menuId),
                eq(schema.menuCategories.organizationId, actor.organizationId),
                eq(schema.menuCategories.outletId, actor.outletId),
              ),
            )
            .limit(1);
          if (!parent) {
            throw new NotFoundException('Parent category not found in this menu.');
          }
        }

        const [category] = await tx
          .insert(schema.menuCategories)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            menuId,
            parentCategoryId: input.parentCategoryId ?? null,
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            imageUrl: input.imageUrl ?? null,
            isActive: input.isActive,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.menuCategories.id,
            organizationId: schema.menuCategories.organizationId,
            outletId: schema.menuCategories.outletId,
            menuId: schema.menuCategories.menuId,
            parentCategoryId: schema.menuCategories.parentCategoryId,
            name: schema.menuCategories.name,
            slug: schema.menuCategories.slug,
            description: schema.menuCategories.description,
            imageUrl: schema.menuCategories.imageUrl,
            isActive: schema.menuCategories.isActive,
            displayOrder: schema.menuCategories.displayOrder,
          });

        if (!category) throw new Error('Failed to create category.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_category.created',
          entityType: 'menu_category',
          entityId: category.id,
          metadata: { menuId, slug: category.slug, parentCategoryId: category.parentCategoryId },
        });

        return category;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          `Category with slug "${input.slug}" already exists in this menu.`,
        );
      }
      throw err;
    }
  }

  async updateCategory(
    actor: OutletActorContext,
    menuId: string,
    categoryId: string,
    input: UpdateMenuCategoryInput,
  ) {
    return this.databaseService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: schema.menuCategories.id })
        .from(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.id, categoryId),
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (!existing) throw new NotFoundException('Category not found.');

      if (input.parentCategoryId !== undefined && input.parentCategoryId !== null) {
        if (input.parentCategoryId === categoryId) {
          throw new BadRequestException('A category cannot be its own parent.');
        }

        // Prevent cycles by walking up the parent chain within the same menu.
        const allCats = await tx
          .select({
            id: schema.menuCategories.id,
            parentCategoryId: schema.menuCategories.parentCategoryId,
          })
          .from(schema.menuCategories)
          .where(eq(schema.menuCategories.menuId, menuId));

        const parentMap = new Map(allCats.map((c) => [c.id, c.parentCategoryId]));
        if (!parentMap.has(input.parentCategoryId)) {
          throw new NotFoundException('Parent category not found in this menu.');
        }

        let cursor: string | null | undefined = input.parentCategoryId;
        while (cursor) {
          if (cursor === categoryId) {
            throw new BadRequestException('Circular category hierarchy is not allowed.');
          }
          cursor = parentMap.get(cursor);
        }
      }

      const [updated] = await tx
        .update(schema.menuCategories)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.parentCategoryId !== undefined
            ? { parentCategoryId: input.parentCategoryId }
            : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.menuCategories.id, categoryId),
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
          ),
        )
        .returning({
          id: schema.menuCategories.id,
          organizationId: schema.menuCategories.organizationId,
          outletId: schema.menuCategories.outletId,
          menuId: schema.menuCategories.menuId,
          parentCategoryId: schema.menuCategories.parentCategoryId,
          name: schema.menuCategories.name,
          slug: schema.menuCategories.slug,
          description: schema.menuCategories.description,
          imageUrl: schema.menuCategories.imageUrl,
          isActive: schema.menuCategories.isActive,
          displayOrder: schema.menuCategories.displayOrder,
        });

      if (!updated) throw new NotFoundException('Category not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_category.updated',
        entityType: 'menu_category',
        entityId: categoryId,
        metadata: { menuId, updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }

  async deleteCategory(
    actor: OutletActorContext,
    menuId: string,
    categoryId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [child] = await tx
        .select({ id: schema.menuCategories.id })
        .from(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.parentCategoryId, categoryId),
            eq(schema.menuCategories.menuId, menuId),
          ),
        )
        .limit(1);

      if (child) {
        throw new ConflictException(
          'Cannot delete category while subcategories exist. Remove or move subcategories first.',
        );
      }

      const [deleted] = await tx
        .delete(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.id, categoryId),
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
          ),
        )
        .returning({ id: schema.menuCategories.id });

      if (!deleted) throw new NotFoundException('Category not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_category.deleted',
        entityType: 'menu_category',
        entityId: categoryId,
        metadata: { menuId },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  async reorderCategories(
    actor: OutletActorContext,
    menuId: string,
    input: ReorderInput,
  ): Promise<{ updated: number }> {
    return this.databaseService.db.transaction(async (tx) => {
      const ids = input.items.map((i) => i.id);
      const existing = await tx
        .select({ id: schema.menuCategories.id })
        .from(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
            inArray(schema.menuCategories.id, ids),
          ),
        );

      if (existing.length !== ids.length) {
        throw new NotFoundException('One or more categories were not found in this menu.');
      }

      for (const item of input.items) {
        await tx
          .update(schema.menuCategories)
          .set({ displayOrder: item.displayOrder, updatedAt: new Date() })
          .where(
            and(
              eq(schema.menuCategories.id, item.id),
              eq(schema.menuCategories.menuId, menuId),
              eq(schema.menuCategories.organizationId, actor.organizationId),
              eq(schema.menuCategories.outletId, actor.outletId),
            ),
          );
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_categories.reordered',
        entityType: 'menu_category',
        metadata: { menuId, count: input.items.length },
      });

      return { updated: input.items.length };
    });
  }

  async attachItemToCategory(
    actor: OutletActorContext,
    menuId: string,
    categoryId: string,
    input: AttachItemToCategoryInput,
  ) {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [category] = await tx
          .select({ id: schema.menuCategories.id })
          .from(schema.menuCategories)
          .where(
            and(
              eq(schema.menuCategories.id, categoryId),
              eq(schema.menuCategories.menuId, menuId),
              eq(schema.menuCategories.organizationId, actor.organizationId),
              eq(schema.menuCategories.outletId, actor.outletId),
            ),
          )
          .limit(1);
        if (!category) throw new NotFoundException('Category not found.');

        const [item] = await tx
          .select({ id: schema.menuItems.id })
          .from(schema.menuItems)
          .where(
            and(
              eq(schema.menuItems.id, input.menuItemId),
              eq(schema.menuItems.organizationId, actor.organizationId),
            ),
          )
          .limit(1);
        if (!item) throw new NotFoundException('Menu item not found.');

        const [placement] = await tx
          .insert(schema.menuCategoryItems)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            categoryId,
            menuItemId: input.menuItemId,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.menuCategoryItems.id,
            categoryId: schema.menuCategoryItems.categoryId,
            menuItemId: schema.menuCategoryItems.menuItemId,
            displayOrder: schema.menuCategoryItems.displayOrder,
          });

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_category_item.attached',
          entityType: 'menu_category_item',
          entityId: placement?.id ?? null,
          metadata: { menuId, categoryId, menuItemId: input.menuItemId },
        });

        return placement;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Menu item is already in this category.');
      }
      throw err;
    }
  }

  async detachItemFromCategory(
    actor: OutletActorContext,
    menuId: string,
    categoryId: string,
    menuItemId: string,
  ): Promise<{ removed: true }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [category] = await tx
        .select({ id: schema.menuCategories.id })
        .from(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.id, categoryId),
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
          ),
        )
        .limit(1);
      if (!category) throw new NotFoundException('Category not found.');

      const [deleted] = await tx
        .delete(schema.menuCategoryItems)
        .where(
          and(
            eq(schema.menuCategoryItems.categoryId, categoryId),
            eq(schema.menuCategoryItems.menuItemId, menuItemId),
            eq(schema.menuCategoryItems.organizationId, actor.organizationId),
            eq(schema.menuCategoryItems.outletId, actor.outletId),
          ),
        )
        .returning({ id: schema.menuCategoryItems.id });

      if (!deleted) throw new NotFoundException('Menu item is not in this category.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_category_item.detached',
        entityType: 'menu_category_item',
        entityId: deleted.id,
        metadata: { menuId, categoryId, menuItemId },
      });

      return { removed: true };
    });
  }

  async reorderCategoryItems(
    actor: OutletActorContext,
    menuId: string,
    categoryId: string,
    input: ReorderInput,
  ): Promise<{ updated: number }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [category] = await tx
        .select({ id: schema.menuCategories.id })
        .from(schema.menuCategories)
        .where(
          and(
            eq(schema.menuCategories.id, categoryId),
            eq(schema.menuCategories.menuId, menuId),
            eq(schema.menuCategories.organizationId, actor.organizationId),
            eq(schema.menuCategories.outletId, actor.outletId),
          ),
        )
        .limit(1);
      if (!category) throw new NotFoundException('Category not found.');

      const itemIds = input.items.map((i) => i.id);
      const existing = await tx
        .select({ menuItemId: schema.menuCategoryItems.menuItemId })
        .from(schema.menuCategoryItems)
        .where(
          and(
            eq(schema.menuCategoryItems.categoryId, categoryId),
            eq(schema.menuCategoryItems.organizationId, actor.organizationId),
            eq(schema.menuCategoryItems.outletId, actor.outletId),
            inArray(schema.menuCategoryItems.menuItemId, itemIds),
          ),
        );

      if (existing.length !== itemIds.length) {
        throw new NotFoundException('One or more items were not found in this category.');
      }

      for (const item of input.items) {
        await tx
          .update(schema.menuCategoryItems)
          .set({ displayOrder: item.displayOrder, updatedAt: new Date() })
          .where(
            and(
              eq(schema.menuCategoryItems.categoryId, categoryId),
              eq(schema.menuCategoryItems.menuItemId, item.id),
              eq(schema.menuCategoryItems.organizationId, actor.organizationId),
              eq(schema.menuCategoryItems.outletId, actor.outletId),
            ),
          );
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_category_items.reordered',
        entityType: 'menu_category_item',
        metadata: { menuId, categoryId, count: input.items.length },
      });

      return { updated: input.items.length };
    });
  }

  // ---- Menu Items ----

  async listMenuItems(
    organizationId: string,
    query: ListMenuItemsQuery,
  ): Promise<MenuItemSummary[]> {
    const conditions = [eq(schema.menuItems.organizationId, organizationId)];
    if (query.isEnabled !== undefined) {
      conditions.push(eq(schema.menuItems.isEnabled, query.isEnabled));
    }
    if (query.search && query.search.trim() !== '') {
      const pattern = `%${query.search.trim()}%`;
      const searchFilter = or(
        ilike(schema.menuItems.name, pattern),
        ilike(schema.menuItems.description, pattern),
        ilike(schema.menuItems.slug, pattern),
      );
      if (searchFilter) conditions.push(searchFilter);
    }

    const items = await this.databaseService.db
      .select({
        id: schema.menuItems.id,
        organizationId: schema.menuItems.organizationId,
        name: schema.menuItems.name,
        slug: schema.menuItems.slug,
        description: schema.menuItems.description,
        imageUrl: schema.menuItems.imageUrl,
        basePriceMinor: schema.menuItems.basePriceMinor,
        currency: schema.menuItems.currency,
        taxRateBps: schema.menuItems.taxRateBps,
        isEnabled: schema.menuItems.isEnabled,
        isAvailable: schema.menuItems.isAvailable,
        isSoldOut: schema.menuItems.isSoldOut,
        displayOrder: schema.menuItems.displayOrder,
      })
      .from(schema.menuItems)
      .where(and(...conditions))
      .orderBy(asc(schema.menuItems.displayOrder), asc(schema.menuItems.name));

    if (!query.outletId || items.length === 0) {
      return items;
    }

    const [outlet] = await this.databaseService.db
      .select({ id: schema.outlets.id })
      .from(schema.outlets)
      .where(
        and(
          eq(schema.outlets.id, query.outletId),
          eq(schema.outlets.organizationId, organizationId),
        ),
      )
      .limit(1);

    if (!outlet) {
      throw new NotFoundException('Outlet not found.');
    }

    const overrides = await this.loadOutletOverridesByItem(
      organizationId,
      query.outletId,
      items.map((i) => i.id),
    );

    return items.map((item) => ({
      ...item,
      effective: computeEffective(item, overrides.get(item.id)),
    }));
  }

  async getMenuItemDetail(organizationId: string, itemId: string): Promise<MenuItemDetail> {
    const [item] = await this.databaseService.db
      .select({
        id: schema.menuItems.id,
        organizationId: schema.menuItems.organizationId,
        name: schema.menuItems.name,
        slug: schema.menuItems.slug,
        description: schema.menuItems.description,
        imageUrl: schema.menuItems.imageUrl,
        basePriceMinor: schema.menuItems.basePriceMinor,
        currency: schema.menuItems.currency,
        taxRateBps: schema.menuItems.taxRateBps,
        isEnabled: schema.menuItems.isEnabled,
        isAvailable: schema.menuItems.isAvailable,
        isSoldOut: schema.menuItems.isSoldOut,
        displayOrder: schema.menuItems.displayOrder,
      })
      .from(schema.menuItems)
      .where(
        and(eq(schema.menuItems.id, itemId), eq(schema.menuItems.organizationId, organizationId)),
      )
      .limit(1);

    if (!item) throw new NotFoundException('Menu item not found.');

    const [variantsByItem, groupsByItem, outletOverrides] = await Promise.all([
      this.loadVariantsByItem(organizationId, [itemId]),
      this.loadModifierGroupsByItem(organizationId, [itemId]),
      this.databaseService.db
        .select({
          id: schema.menuItemOutletOverrides.id,
          organizationId: schema.menuItemOutletOverrides.organizationId,
          outletId: schema.menuItemOutletOverrides.outletId,
          menuItemId: schema.menuItemOutletOverrides.menuItemId,
          priceMinor: schema.menuItemOutletOverrides.priceMinor,
          isEnabled: schema.menuItemOutletOverrides.isEnabled,
          isAvailable: schema.menuItemOutletOverrides.isAvailable,
          isSoldOut: schema.menuItemOutletOverrides.isSoldOut,
        })
        .from(schema.menuItemOutletOverrides)
        .where(
          and(
            eq(schema.menuItemOutletOverrides.organizationId, organizationId),
            eq(schema.menuItemOutletOverrides.menuItemId, itemId),
          ),
        ),
    ]);

    return {
      ...item,
      variants: variantsByItem.get(itemId) ?? [],
      modifierGroups: groupsByItem.get(itemId) ?? [],
      outletOverrides,
    };
  }

  async createMenuItem(actor: ActorContext, input: CreateMenuItemInput): Promise<MenuItemDetail> {
    if (input.variants && input.variants.filter((v) => v.isDefault).length > 1) {
      throw new BadRequestException('Only one variant can be marked as default.');
    }

    try {
      const createdId = await this.databaseService.db.transaction(async (tx) => {
        const [item] = await tx
          .insert(schema.menuItems)
          .values({
            organizationId: actor.organizationId,
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            imageUrl: input.imageUrl ?? null,
            basePriceMinor: input.basePriceMinor,
            currency: input.currency,
            taxRateBps: input.taxRateBps,
            isEnabled: input.isEnabled,
            isAvailable: input.isAvailable,
            isSoldOut: input.isSoldOut,
            displayOrder: input.displayOrder,
          })
          .returning({ id: schema.menuItems.id });

        if (!item) throw new Error('Failed to create menu item.');

        if (input.variants && input.variants.length > 0) {
          await tx.insert(schema.menuItemVariants).values(
            input.variants.map((v) => ({
              organizationId: actor.organizationId,
              menuItemId: item.id,
              name: v.name,
              sku: v.sku ?? null,
              priceMinor: v.priceMinor,
              isDefault: v.isDefault,
              isAvailable: v.isAvailable,
              isSoldOut: v.isSoldOut,
              displayOrder: v.displayOrder,
            })),
          );
        }

        const uniqueGroupIds = [...new Set(input.modifierGroupIds ?? [])];
        if (uniqueGroupIds.length > 0) {
          const validGroups = await tx
            .select({ id: schema.modifierGroups.id })
            .from(schema.modifierGroups)
            .where(
              and(
                eq(schema.modifierGroups.organizationId, actor.organizationId),
                inArray(schema.modifierGroups.id, uniqueGroupIds),
              ),
            );
          if (validGroups.length !== uniqueGroupIds.length) {
            throw new NotFoundException(
              'One or more modifier groups were not found in this organization.',
            );
          }

          await tx.insert(schema.menuItemModifierGroups).values(
            uniqueGroupIds.map((groupId, idx) => ({
              organizationId: actor.organizationId,
              menuItemId: item.id,
              modifierGroupId: groupId,
              displayOrder: idx,
            })),
          );
        }

        if (input.categoryPlacement) {
          const { outletId, categoryId, displayOrder } = input.categoryPlacement;
          const [category] = await tx
            .select({ id: schema.menuCategories.id })
            .from(schema.menuCategories)
            .where(
              and(
                eq(schema.menuCategories.id, categoryId),
                eq(schema.menuCategories.organizationId, actor.organizationId),
                eq(schema.menuCategories.outletId, outletId),
              ),
            )
            .limit(1);

          if (!category) {
            throw new NotFoundException('Target category not found in the specified outlet.');
          }

          await tx.insert(schema.menuCategoryItems).values({
            organizationId: actor.organizationId,
            outletId,
            categoryId,
            menuItemId: item.id,
            displayOrder,
          });
        }

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: input.categoryPlacement?.outletId ?? null,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_item.created',
          entityType: 'menu_item',
          entityId: item.id,
          metadata: {
            slug: input.slug,
            basePriceMinor: input.basePriceMinor,
            variantCount: input.variants?.length ?? 0,
            modifierGroupCount: uniqueGroupIds.length,
          },
        });

        return item.id;
      });

      return this.getMenuItemDetail(actor.organizationId, createdId);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          `Menu item with slug "${input.slug}" or duplicate variant name already exists.`,
        );
      }
      if (isCheckViolation(err)) {
        throw new BadRequestException('Invalid menu item constraint value.');
      }
      throw err;
    }
  }

  async updateMenuItem(
    actor: ActorContext,
    itemId: string,
    input: UpdateMenuItemInput,
  ): Promise<MenuItemSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.menuItems)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.basePriceMinor !== undefined ? { basePriceMinor: input.basePriceMinor } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.taxRateBps !== undefined ? { taxRateBps: input.taxRateBps } : {}),
          ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
          ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
          ...(input.isSoldOut !== undefined ? { isSoldOut: input.isSoldOut } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.menuItems.id, itemId),
            eq(schema.menuItems.organizationId, actor.organizationId),
          ),
        )
        .returning({
          id: schema.menuItems.id,
          organizationId: schema.menuItems.organizationId,
          name: schema.menuItems.name,
          slug: schema.menuItems.slug,
          description: schema.menuItems.description,
          imageUrl: schema.menuItems.imageUrl,
          basePriceMinor: schema.menuItems.basePriceMinor,
          currency: schema.menuItems.currency,
          taxRateBps: schema.menuItems.taxRateBps,
          isEnabled: schema.menuItems.isEnabled,
          isAvailable: schema.menuItems.isAvailable,
          isSoldOut: schema.menuItems.isSoldOut,
          displayOrder: schema.menuItems.displayOrder,
        });

      if (!updated) throw new NotFoundException('Menu item not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item.updated',
        entityType: 'menu_item',
        entityId: itemId,
        metadata: { updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }

  updateItemAvailability(
    actor: ActorContext,
    itemId: string,
    input: UpdateItemAvailabilityInput,
  ): Promise<MenuItemSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.menuItems)
        .set({
          ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
          ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
          ...(input.isSoldOut !== undefined ? { isSoldOut: input.isSoldOut } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.menuItems.id, itemId),
            eq(schema.menuItems.organizationId, actor.organizationId),
          ),
        )
        .returning({
          id: schema.menuItems.id,
          organizationId: schema.menuItems.organizationId,
          name: schema.menuItems.name,
          slug: schema.menuItems.slug,
          description: schema.menuItems.description,
          imageUrl: schema.menuItems.imageUrl,
          basePriceMinor: schema.menuItems.basePriceMinor,
          currency: schema.menuItems.currency,
          taxRateBps: schema.menuItems.taxRateBps,
          isEnabled: schema.menuItems.isEnabled,
          isAvailable: schema.menuItems.isAvailable,
          isSoldOut: schema.menuItems.isSoldOut,
          displayOrder: schema.menuItems.displayOrder,
        });

      if (!updated) throw new NotFoundException('Menu item not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item.availability_updated',
        entityType: 'menu_item',
        entityId: itemId,
        metadata: { ...input },
      });

      return updated;
    });
  }

  async deleteMenuItem(
    actor: ActorContext,
    itemId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.menuItems)
        .where(
          and(
            eq(schema.menuItems.id, itemId),
            eq(schema.menuItems.organizationId, actor.organizationId),
          ),
        )
        .returning({ id: schema.menuItems.id, slug: schema.menuItems.slug });

      if (!deleted) throw new NotFoundException('Menu item not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item.deleted',
        entityType: 'menu_item',
        entityId: itemId,
        metadata: { slug: deleted.slug },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  // ---- Outlet-Specific Pricing & Availability Overrides ----

  async upsertOutletItemOverride(
    actor: OutletActorContext,
    itemId: string,
    input: UpsertOutletItemOverrideInput,
  ): Promise<OutletOverrideSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [item] = await tx
        .select({ id: schema.menuItems.id })
        .from(schema.menuItems)
        .where(
          and(
            eq(schema.menuItems.id, itemId),
            eq(schema.menuItems.organizationId, actor.organizationId),
          ),
        )
        .limit(1);
      if (!item) throw new NotFoundException('Menu item not found.');

      const updateValues = {
        ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
        ...(input.isSoldOut !== undefined ? { isSoldOut: input.isSoldOut } : {}),
        updatedAt: new Date(),
      };

      const [override] = await tx
        .insert(schema.menuItemOutletOverrides)
        .values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          menuItemId: itemId,
          priceMinor: input.priceMinor ?? null,
          isEnabled: input.isEnabled ?? null,
          isAvailable: input.isAvailable ?? null,
          isSoldOut: input.isSoldOut ?? null,
        })
        .onConflictDoUpdate({
          target: [
            schema.menuItemOutletOverrides.outletId,
            schema.menuItemOutletOverrides.menuItemId,
          ],
          set: updateValues,
        })
        .returning({
          id: schema.menuItemOutletOverrides.id,
          organizationId: schema.menuItemOutletOverrides.organizationId,
          outletId: schema.menuItemOutletOverrides.outletId,
          menuItemId: schema.menuItemOutletOverrides.menuItemId,
          priceMinor: schema.menuItemOutletOverrides.priceMinor,
          isEnabled: schema.menuItemOutletOverrides.isEnabled,
          isAvailable: schema.menuItemOutletOverrides.isAvailable,
          isSoldOut: schema.menuItemOutletOverrides.isSoldOut,
        });

      if (!override) throw new Error('Failed to save outlet item override.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item_outlet_override.upserted',
        entityType: 'menu_item_outlet_override',
        entityId: override.id,
        metadata: { menuItemId: itemId, ...input },
      });

      return override;
    });
  }

  async deleteOutletItemOverride(
    actor: OutletActorContext,
    itemId: string,
  ): Promise<{ deleted: true }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.menuItemOutletOverrides)
        .where(
          and(
            eq(schema.menuItemOutletOverrides.organizationId, actor.organizationId),
            eq(schema.menuItemOutletOverrides.outletId, actor.outletId),
            eq(schema.menuItemOutletOverrides.menuItemId, itemId),
          ),
        )
        .returning({ id: schema.menuItemOutletOverrides.id });

      if (!deleted) throw new NotFoundException('Outlet override not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item_outlet_override.deleted',
        entityType: 'menu_item_outlet_override',
        entityId: deleted.id,
        metadata: { menuItemId: itemId },
      });

      return { deleted: true };
    });
  }

  // ---- Variants / Sizes ----

  async createVariant(
    actor: ActorContext,
    itemId: string,
    input: CreateItemVariantInput,
  ): Promise<ItemVariantSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [item] = await tx
          .select({ id: schema.menuItems.id })
          .from(schema.menuItems)
          .where(
            and(
              eq(schema.menuItems.id, itemId),
              eq(schema.menuItems.organizationId, actor.organizationId),
            ),
          )
          .limit(1);
        if (!item) throw new NotFoundException('Menu item not found.');

        if (input.isDefault) {
          await tx
            .update(schema.menuItemVariants)
            .set({ isDefault: false, updatedAt: new Date() })
            .where(
              and(
                eq(schema.menuItemVariants.menuItemId, itemId),
                eq(schema.menuItemVariants.organizationId, actor.organizationId),
                eq(schema.menuItemVariants.isDefault, true),
              ),
            );
        }

        const [variant] = await tx
          .insert(schema.menuItemVariants)
          .values({
            organizationId: actor.organizationId,
            menuItemId: itemId,
            name: input.name,
            sku: input.sku ?? null,
            priceMinor: input.priceMinor,
            isDefault: input.isDefault,
            isAvailable: input.isAvailable,
            isSoldOut: input.isSoldOut,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.menuItemVariants.id,
            menuItemId: schema.menuItemVariants.menuItemId,
            name: schema.menuItemVariants.name,
            sku: schema.menuItemVariants.sku,
            priceMinor: schema.menuItemVariants.priceMinor,
            isDefault: schema.menuItemVariants.isDefault,
            isAvailable: schema.menuItemVariants.isAvailable,
            isSoldOut: schema.menuItemVariants.isSoldOut,
            displayOrder: schema.menuItemVariants.displayOrder,
          });

        if (!variant) throw new Error('Failed to create variant.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_item_variant.created',
          entityType: 'menu_item_variant',
          entityId: variant.id,
          metadata: { menuItemId: itemId, name: variant.name, priceMinor: variant.priceMinor },
        });

        return variant;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(`Variant "${input.name}" already exists for this item.`);
      }
      throw err;
    }
  }

  async updateVariant(
    actor: ActorContext,
    itemId: string,
    variantId: string,
    input: UpdateItemVariantInput,
  ): Promise<ItemVariantSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        if (input.isDefault === true) {
          await tx
            .update(schema.menuItemVariants)
            .set({ isDefault: false, updatedAt: new Date() })
            .where(
              and(
                eq(schema.menuItemVariants.menuItemId, itemId),
                eq(schema.menuItemVariants.organizationId, actor.organizationId),
                eq(schema.menuItemVariants.isDefault, true),
              ),
            );
        }

        const [updated] = await tx
          .update(schema.menuItemVariants)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.sku !== undefined ? { sku: input.sku } : {}),
            ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
            ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
            ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
            ...(input.isSoldOut !== undefined ? { isSoldOut: input.isSoldOut } : {}),
            ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.menuItemVariants.id, variantId),
              eq(schema.menuItemVariants.menuItemId, itemId),
              eq(schema.menuItemVariants.organizationId, actor.organizationId),
            ),
          )
          .returning({
            id: schema.menuItemVariants.id,
            menuItemId: schema.menuItemVariants.menuItemId,
            name: schema.menuItemVariants.name,
            sku: schema.menuItemVariants.sku,
            priceMinor: schema.menuItemVariants.priceMinor,
            isDefault: schema.menuItemVariants.isDefault,
            isAvailable: schema.menuItemVariants.isAvailable,
            isSoldOut: schema.menuItemVariants.isSoldOut,
            displayOrder: schema.menuItemVariants.displayOrder,
          });

        if (!updated) throw new NotFoundException('Variant not found.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_item_variant.updated',
          entityType: 'menu_item_variant',
          entityId: variantId,
          metadata: { menuItemId: itemId, updatedFields: Object.keys(input) },
        });

        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('A variant with that name already exists for this item.');
      }
      throw err;
    }
  }

  async deleteVariant(
    actor: ActorContext,
    itemId: string,
    variantId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.menuItemVariants)
        .where(
          and(
            eq(schema.menuItemVariants.id, variantId),
            eq(schema.menuItemVariants.menuItemId, itemId),
            eq(schema.menuItemVariants.organizationId, actor.organizationId),
          ),
        )
        .returning({ id: schema.menuItemVariants.id });

      if (!deleted) throw new NotFoundException('Variant not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item_variant.deleted',
        entityType: 'menu_item_variant',
        entityId: variantId,
        metadata: { menuItemId: itemId },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  // ---- Modifier Groups & Modifiers ----

  async listModifierGroups(organizationId: string): Promise<ModifierGroupSummary[]> {
    const groups = await this.databaseService.db
      .select({
        id: schema.modifierGroups.id,
        organizationId: schema.modifierGroups.organizationId,
        name: schema.modifierGroups.name,
        description: schema.modifierGroups.description,
        minSelect: schema.modifierGroups.minSelect,
        maxSelect: schema.modifierGroups.maxSelect,
        isRequired: schema.modifierGroups.isRequired,
        isActive: schema.modifierGroups.isActive,
        displayOrder: schema.modifierGroups.displayOrder,
      })
      .from(schema.modifierGroups)
      .where(eq(schema.modifierGroups.organizationId, organizationId))
      .orderBy(asc(schema.modifierGroups.displayOrder), asc(schema.modifierGroups.name));

    if (groups.length === 0) return [];

    const modifierRows = await this.databaseService.db
      .select({
        id: schema.modifiers.id,
        modifierGroupId: schema.modifiers.modifierGroupId,
        name: schema.modifiers.name,
        priceMinor: schema.modifiers.priceMinor,
        isAvailable: schema.modifiers.isAvailable,
        isSoldOut: schema.modifiers.isSoldOut,
        displayOrder: schema.modifiers.displayOrder,
      })
      .from(schema.modifiers)
      .where(
        and(
          eq(schema.modifiers.organizationId, organizationId),
          inArray(
            schema.modifiers.modifierGroupId,
            groups.map((g) => g.id),
          ),
        ),
      )
      .orderBy(asc(schema.modifiers.displayOrder), asc(schema.modifiers.name));

    const modsByGroup = new Map<string, ModifierSummary[]>();
    for (const mod of modifierRows) {
      const list = modsByGroup.get(mod.modifierGroupId) ?? [];
      list.push(mod);
      modsByGroup.set(mod.modifierGroupId, list);
    }

    return groups.map((group) => ({
      ...group,
      modifiers: modsByGroup.get(group.id) ?? [],
    }));
  }

  async createModifierGroup(
    actor: ActorContext,
    input: CreateModifierGroupInput,
  ): Promise<ModifierGroupSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [group] = await tx
          .insert(schema.modifierGroups)
          .values({
            organizationId: actor.organizationId,
            name: input.name,
            description: input.description ?? null,
            minSelect: input.minSelect,
            maxSelect: input.maxSelect ?? null,
            isRequired: input.isRequired,
            isActive: input.isActive,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.modifierGroups.id,
            organizationId: schema.modifierGroups.organizationId,
            name: schema.modifierGroups.name,
            description: schema.modifierGroups.description,
            minSelect: schema.modifierGroups.minSelect,
            maxSelect: schema.modifierGroups.maxSelect,
            isRequired: schema.modifierGroups.isRequired,
            isActive: schema.modifierGroups.isActive,
            displayOrder: schema.modifierGroups.displayOrder,
          });

        if (!group) throw new Error('Failed to create modifier group.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'modifier_group.created',
          entityType: 'modifier_group',
          entityId: group.id,
          metadata: { name: group.name },
        });

        return { ...group, modifiers: [] };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(`Modifier group "${input.name}" already exists.`);
      }
      throw err;
    }
  }

  async updateModifierGroup(actor: ActorContext, groupId: string, input: UpdateModifierGroupInput) {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.modifierGroups.id,
            minSelect: schema.modifierGroups.minSelect,
            maxSelect: schema.modifierGroups.maxSelect,
          })
          .from(schema.modifierGroups)
          .where(
            and(
              eq(schema.modifierGroups.id, groupId),
              eq(schema.modifierGroups.organizationId, actor.organizationId),
            ),
          )
          .limit(1);

        if (!existing) throw new NotFoundException('Modifier group not found.');

        const nextMin = input.minSelect ?? existing.minSelect;
        const nextMax = input.maxSelect === undefined ? existing.maxSelect : input.maxSelect;
        if (nextMax !== null && nextMax < nextMin) {
          throw new BadRequestException('maxSelect must be greater than or equal to minSelect.');
        }

        const [updated] = await tx
          .update(schema.modifierGroups)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.minSelect !== undefined ? { minSelect: input.minSelect } : {}),
            ...(input.maxSelect !== undefined ? { maxSelect: input.maxSelect } : {}),
            ...(input.isRequired !== undefined ? { isRequired: input.isRequired } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.modifierGroups.id, groupId),
              eq(schema.modifierGroups.organizationId, actor.organizationId),
            ),
          )
          .returning({
            id: schema.modifierGroups.id,
            organizationId: schema.modifierGroups.organizationId,
            name: schema.modifierGroups.name,
            description: schema.modifierGroups.description,
            minSelect: schema.modifierGroups.minSelect,
            maxSelect: schema.modifierGroups.maxSelect,
            isRequired: schema.modifierGroups.isRequired,
            isActive: schema.modifierGroups.isActive,
            displayOrder: schema.modifierGroups.displayOrder,
          });

        if (!updated) throw new NotFoundException('Modifier group not found.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'modifier_group.updated',
          entityType: 'modifier_group',
          entityId: groupId,
          metadata: { updatedFields: Object.keys(input) },
        });

        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('A modifier group with that name already exists.');
      }
      throw err;
    }
  }

  async deleteModifierGroup(
    actor: ActorContext,
    groupId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.modifierGroups)
        .where(
          and(
            eq(schema.modifierGroups.id, groupId),
            eq(schema.modifierGroups.organizationId, actor.organizationId),
          ),
        )
        .returning({ id: schema.modifierGroups.id });

      if (!deleted) throw new NotFoundException('Modifier group not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'modifier_group.deleted',
        entityType: 'modifier_group',
        entityId: groupId,
      });

      return { deleted: true, id: deleted.id };
    });
  }

  async createModifier(
    actor: ActorContext,
    groupId: string,
    input: CreateModifierInput,
  ): Promise<ModifierSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [group] = await tx
          .select({ id: schema.modifierGroups.id })
          .from(schema.modifierGroups)
          .where(
            and(
              eq(schema.modifierGroups.id, groupId),
              eq(schema.modifierGroups.organizationId, actor.organizationId),
            ),
          )
          .limit(1);
        if (!group) throw new NotFoundException('Modifier group not found.');

        const [mod] = await tx
          .insert(schema.modifiers)
          .values({
            organizationId: actor.organizationId,
            modifierGroupId: groupId,
            name: input.name,
            priceMinor: input.priceMinor,
            isAvailable: input.isAvailable,
            isSoldOut: input.isSoldOut,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.modifiers.id,
            modifierGroupId: schema.modifiers.modifierGroupId,
            name: schema.modifiers.name,
            priceMinor: schema.modifiers.priceMinor,
            isAvailable: schema.modifiers.isAvailable,
            isSoldOut: schema.modifiers.isSoldOut,
            displayOrder: schema.modifiers.displayOrder,
          });

        if (!mod) throw new Error('Failed to create modifier.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'modifier.created',
          entityType: 'modifier',
          entityId: mod.id,
          metadata: { modifierGroupId: groupId, name: mod.name, priceMinor: mod.priceMinor },
        });

        return mod;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(`Modifier "${input.name}" already exists in this group.`);
      }
      throw err;
    }
  }

  async updateModifier(
    actor: ActorContext,
    groupId: string,
    modifierId: string,
    input: UpdateModifierInput,
  ): Promise<ModifierSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(schema.modifiers)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
            ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
            ...(input.isSoldOut !== undefined ? { isSoldOut: input.isSoldOut } : {}),
            ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.modifiers.id, modifierId),
              eq(schema.modifiers.modifierGroupId, groupId),
              eq(schema.modifiers.organizationId, actor.organizationId),
            ),
          )
          .returning({
            id: schema.modifiers.id,
            modifierGroupId: schema.modifiers.modifierGroupId,
            name: schema.modifiers.name,
            priceMinor: schema.modifiers.priceMinor,
            isAvailable: schema.modifiers.isAvailable,
            isSoldOut: schema.modifiers.isSoldOut,
            displayOrder: schema.modifiers.displayOrder,
          });

        if (!updated) throw new NotFoundException('Modifier not found.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'modifier.updated',
          entityType: 'modifier',
          entityId: modifierId,
          metadata: { modifierGroupId: groupId, updatedFields: Object.keys(input) },
        });

        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('A modifier with that name already exists in this group.');
      }
      throw err;
    }
  }

  async deleteModifier(
    actor: ActorContext,
    groupId: string,
    modifierId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.modifiers)
        .where(
          and(
            eq(schema.modifiers.id, modifierId),
            eq(schema.modifiers.modifierGroupId, groupId),
            eq(schema.modifiers.organizationId, actor.organizationId),
          ),
        )
        .returning({ id: schema.modifiers.id });

      if (!deleted) throw new NotFoundException('Modifier not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'modifier.deleted',
        entityType: 'modifier',
        entityId: modifierId,
        metadata: { modifierGroupId: groupId },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  async attachModifierGroupToItem(
    actor: ActorContext,
    itemId: string,
    input: AttachModifierGroupInput,
  ) {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [item] = await tx
          .select({ id: schema.menuItems.id })
          .from(schema.menuItems)
          .where(
            and(
              eq(schema.menuItems.id, itemId),
              eq(schema.menuItems.organizationId, actor.organizationId),
            ),
          )
          .limit(1);
        if (!item) throw new NotFoundException('Menu item not found.');

        const [group] = await tx
          .select({ id: schema.modifierGroups.id })
          .from(schema.modifierGroups)
          .where(
            and(
              eq(schema.modifierGroups.id, input.modifierGroupId),
              eq(schema.modifierGroups.organizationId, actor.organizationId),
            ),
          )
          .limit(1);
        if (!group) throw new NotFoundException('Modifier group not found.');

        const [link] = await tx
          .insert(schema.menuItemModifierGroups)
          .values({
            organizationId: actor.organizationId,
            menuItemId: itemId,
            modifierGroupId: input.modifierGroupId,
            displayOrder: input.displayOrder,
          })
          .returning({
            id: schema.menuItemModifierGroups.id,
            menuItemId: schema.menuItemModifierGroups.menuItemId,
            modifierGroupId: schema.menuItemModifierGroups.modifierGroupId,
            displayOrder: schema.menuItemModifierGroups.displayOrder,
          });

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'menu_item_modifier_group.attached',
          entityType: 'menu_item_modifier_group',
          entityId: link?.id ?? null,
          metadata: { menuItemId: itemId, modifierGroupId: input.modifierGroupId },
        });

        return link;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Modifier group is already attached to this item.');
      }
      throw err;
    }
  }

  async detachModifierGroupFromItem(
    actor: ActorContext,
    itemId: string,
    groupId: string,
  ): Promise<{ removed: true }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.menuItemModifierGroups)
        .where(
          and(
            eq(schema.menuItemModifierGroups.organizationId, actor.organizationId),
            eq(schema.menuItemModifierGroups.menuItemId, itemId),
            eq(schema.menuItemModifierGroups.modifierGroupId, groupId),
          ),
        )
        .returning({ id: schema.menuItemModifierGroups.id });

      if (!deleted) {
        throw new NotFoundException('Modifier group is not attached to this item.');
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'menu_item_modifier_group.detached',
        entityType: 'menu_item_modifier_group',
        entityId: deleted.id,
        metadata: { menuItemId: itemId, modifierGroupId: groupId },
      });

      return { removed: true };
    });
  }

  // ---- Internal helpers ----

  private async loadVariantsByItem(
    organizationId: string,
    itemIds: string[],
  ): Promise<Map<string, ItemVariantSummary[]>> {
    const rows = await this.databaseService.db
      .select({
        id: schema.menuItemVariants.id,
        menuItemId: schema.menuItemVariants.menuItemId,
        name: schema.menuItemVariants.name,
        sku: schema.menuItemVariants.sku,
        priceMinor: schema.menuItemVariants.priceMinor,
        isDefault: schema.menuItemVariants.isDefault,
        isAvailable: schema.menuItemVariants.isAvailable,
        isSoldOut: schema.menuItemVariants.isSoldOut,
        displayOrder: schema.menuItemVariants.displayOrder,
      })
      .from(schema.menuItemVariants)
      .where(
        and(
          eq(schema.menuItemVariants.organizationId, organizationId),
          inArray(schema.menuItemVariants.menuItemId, itemIds),
        ),
      )
      .orderBy(asc(schema.menuItemVariants.displayOrder), asc(schema.menuItemVariants.name));

    const map = new Map<string, ItemVariantSummary[]>();
    for (const row of rows) {
      const list = map.get(row.menuItemId) ?? [];
      list.push(row);
      map.set(row.menuItemId, list);
    }
    return map;
  }

  private async loadModifierGroupsByItem(
    organizationId: string,
    itemIds: string[],
  ): Promise<Map<string, (ModifierGroupSummary & { linkDisplayOrder: number })[]>> {
    const links = await this.databaseService.db
      .select({
        menuItemId: schema.menuItemModifierGroups.menuItemId,
        linkDisplayOrder: schema.menuItemModifierGroups.displayOrder,
        id: schema.modifierGroups.id,
        organizationId: schema.modifierGroups.organizationId,
        name: schema.modifierGroups.name,
        description: schema.modifierGroups.description,
        minSelect: schema.modifierGroups.minSelect,
        maxSelect: schema.modifierGroups.maxSelect,
        isRequired: schema.modifierGroups.isRequired,
        isActive: schema.modifierGroups.isActive,
        displayOrder: schema.modifierGroups.displayOrder,
      })
      .from(schema.menuItemModifierGroups)
      .innerJoin(
        schema.modifierGroups,
        and(
          eq(schema.modifierGroups.id, schema.menuItemModifierGroups.modifierGroupId),
          eq(schema.modifierGroups.organizationId, organizationId),
        ),
      )
      .where(
        and(
          eq(schema.menuItemModifierGroups.organizationId, organizationId),
          inArray(schema.menuItemModifierGroups.menuItemId, itemIds),
        ),
      )
      .orderBy(asc(schema.menuItemModifierGroups.displayOrder), asc(schema.modifierGroups.name));

    const groupIds = [...new Set(links.map((l) => l.id))];
    const modRows =
      groupIds.length === 0
        ? []
        : await this.databaseService.db
            .select({
              id: schema.modifiers.id,
              modifierGroupId: schema.modifiers.modifierGroupId,
              name: schema.modifiers.name,
              priceMinor: schema.modifiers.priceMinor,
              isAvailable: schema.modifiers.isAvailable,
              isSoldOut: schema.modifiers.isSoldOut,
              displayOrder: schema.modifiers.displayOrder,
            })
            .from(schema.modifiers)
            .where(
              and(
                eq(schema.modifiers.organizationId, organizationId),
                inArray(schema.modifiers.modifierGroupId, groupIds),
              ),
            )
            .orderBy(asc(schema.modifiers.displayOrder), asc(schema.modifiers.name));

    const modsByGroup = new Map<string, ModifierSummary[]>();
    for (const mod of modRows) {
      const list = modsByGroup.get(mod.modifierGroupId) ?? [];
      list.push(mod);
      modsByGroup.set(mod.modifierGroupId, list);
    }

    const map = new Map<string, (ModifierGroupSummary & { linkDisplayOrder: number })[]>();
    for (const link of links) {
      const list = map.get(link.menuItemId) ?? [];
      list.push({
        id: link.id,
        organizationId: link.organizationId,
        name: link.name,
        description: link.description,
        minSelect: link.minSelect,
        maxSelect: link.maxSelect,
        isRequired: link.isRequired,
        isActive: link.isActive,
        displayOrder: link.displayOrder,
        linkDisplayOrder: link.linkDisplayOrder,
        modifiers: modsByGroup.get(link.id) ?? [],
      });
      map.set(link.menuItemId, list);
    }
    return map;
  }

  private async loadOutletOverridesByItem(
    organizationId: string,
    outletId: string,
    itemIds: string[],
  ): Promise<Map<string, OutletOverrideSummary>> {
    const rows = await this.databaseService.db
      .select({
        id: schema.menuItemOutletOverrides.id,
        organizationId: schema.menuItemOutletOverrides.organizationId,
        outletId: schema.menuItemOutletOverrides.outletId,
        menuItemId: schema.menuItemOutletOverrides.menuItemId,
        priceMinor: schema.menuItemOutletOverrides.priceMinor,
        isEnabled: schema.menuItemOutletOverrides.isEnabled,
        isAvailable: schema.menuItemOutletOverrides.isAvailable,
        isSoldOut: schema.menuItemOutletOverrides.isSoldOut,
      })
      .from(schema.menuItemOutletOverrides)
      .where(
        and(
          eq(schema.menuItemOutletOverrides.organizationId, organizationId),
          eq(schema.menuItemOutletOverrides.outletId, outletId),
          inArray(schema.menuItemOutletOverrides.menuItemId, itemIds),
        ),
      );

    return new Map(rows.map((r) => [r.menuItemId, r]));
  }
}
