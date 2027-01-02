import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  attachItemToCategorySchema,
  attachModifierGroupSchema,
  createItemVariantSchema,
  createMenuCategorySchema,
  createMenuItemSchema,
  createMenuSchema,
  createModifierGroupSchema,
  createModifierSchema,
  listMenuItemsQuerySchema,
  reorderSchema,
  updateItemAvailabilitySchema,
  updateItemVariantSchema,
  updateMenuCategorySchema,
  updateMenuItemSchema,
  updateMenuSchema,
  updateModifierGroupSchema,
  updateModifierSchema,
  upsertOutletItemOverrideSchema,
} from '@pos/validation';
import { isUuid } from '../authorization/authorization.service';
import type { AuthorizationContext } from '../authorization/authorization.types';
import { DrizzleMenuRepository } from './menu.repository';
import type { ActorContext, OutletActorContext } from './menu.types';

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
  if (!result.success) {
    const message = result.error.issues.map((i) => i.message).join('; ');
    throw new BadRequestException(message || 'Invalid request payload.');
  }
  return result.data;
}

function assertUuid(id: string, label: string): void {
  if (!isUuid(id)) {
    throw new NotFoundException(`${label} not found.`);
  }
}

function toActor(ctx: AuthorizationContext): ActorContext {
  return {
    organizationId: ctx.organization.id,
    userId: ctx.user.id,
    employeeId: ctx.employee.id,
  };
}

function toOutletActor(ctx: AuthorizationContext): OutletActorContext {
  if (!ctx.outlet) {
    throw new NotFoundException('Outlet not found.');
  }
  return {
    organizationId: ctx.organization.id,
    outletId: ctx.outlet.id,
    userId: ctx.user.id,
    employeeId: ctx.employee.id,
  };
}

@Injectable()
export class MenuService {
  constructor(@Inject(DrizzleMenuRepository) private readonly repo: DrizzleMenuRepository) {}

  // Menus
  listMenus(ctx: AuthorizationContext) {
    const actor = toOutletActor(ctx);
    return this.repo.listMenus(actor.organizationId, actor.outletId);
  }

  getMenuDetail(ctx: AuthorizationContext, menuId: string) {
    assertUuid(menuId, 'Menu');
    const actor = toOutletActor(ctx);
    return this.repo.getMenuDetail(actor.organizationId, actor.outletId, menuId);
  }

  createMenu(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createMenuSchema.safeParse(body));
    return this.repo.createMenu(toOutletActor(ctx), input);
  }

  updateMenu(ctx: AuthorizationContext, menuId: string, body: unknown) {
    assertUuid(menuId, 'Menu');
    const input = parseOrThrow(updateMenuSchema.safeParse(body));
    return this.repo.updateMenu(toOutletActor(ctx), menuId, input);
  }

  deleteMenu(ctx: AuthorizationContext, menuId: string) {
    assertUuid(menuId, 'Menu');
    return this.repo.deleteMenu(toOutletActor(ctx), menuId);
  }

  reorderMenus(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(reorderSchema.safeParse(body));
    return this.repo.reorderMenus(toOutletActor(ctx), input);
  }

  // Categories
  createCategory(ctx: AuthorizationContext, menuId: string, body: unknown) {
    assertUuid(menuId, 'Menu');
    const input = parseOrThrow(createMenuCategorySchema.safeParse(body));
    return this.repo.createCategory(toOutletActor(ctx), menuId, input);
  }

  updateCategory(ctx: AuthorizationContext, menuId: string, categoryId: string, body: unknown) {
    assertUuid(menuId, 'Menu');
    assertUuid(categoryId, 'Category');
    const input = parseOrThrow(updateMenuCategorySchema.safeParse(body));
    return this.repo.updateCategory(toOutletActor(ctx), menuId, categoryId, input);
  }

  deleteCategory(ctx: AuthorizationContext, menuId: string, categoryId: string) {
    assertUuid(menuId, 'Menu');
    assertUuid(categoryId, 'Category');
    return this.repo.deleteCategory(toOutletActor(ctx), menuId, categoryId);
  }

  reorderCategories(ctx: AuthorizationContext, menuId: string, body: unknown) {
    assertUuid(menuId, 'Menu');
    const input = parseOrThrow(reorderSchema.safeParse(body));
    return this.repo.reorderCategories(toOutletActor(ctx), menuId, input);
  }

  attachItemToCategory(
    ctx: AuthorizationContext,
    menuId: string,
    categoryId: string,
    body: unknown,
  ) {
    assertUuid(menuId, 'Menu');
    assertUuid(categoryId, 'Category');
    const input = parseOrThrow(attachItemToCategorySchema.safeParse(body));
    return this.repo.attachItemToCategory(toOutletActor(ctx), menuId, categoryId, input);
  }

  detachItemFromCategory(
    ctx: AuthorizationContext,
    menuId: string,
    categoryId: string,
    menuItemId: string,
  ) {
    assertUuid(menuId, 'Menu');
    assertUuid(categoryId, 'Category');
    assertUuid(menuItemId, 'Menu item');
    return this.repo.detachItemFromCategory(toOutletActor(ctx), menuId, categoryId, menuItemId);
  }

  reorderCategoryItems(
    ctx: AuthorizationContext,
    menuId: string,
    categoryId: string,
    body: unknown,
  ) {
    assertUuid(menuId, 'Menu');
    assertUuid(categoryId, 'Category');
    const input = parseOrThrow(reorderSchema.safeParse(body));
    return this.repo.reorderCategoryItems(toOutletActor(ctx), menuId, categoryId, input);
  }

  // Menu items
  listMenuItems(ctx: AuthorizationContext, rawQuery: unknown) {
    const query = parseOrThrow(listMenuItemsQuerySchema.safeParse(rawQuery));
    return this.repo.listMenuItems(ctx.organization.id, query);
  }

  getMenuItemDetail(ctx: AuthorizationContext, itemId: string) {
    assertUuid(itemId, 'Menu item');
    return this.repo.getMenuItemDetail(ctx.organization.id, itemId);
  }

  createMenuItem(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createMenuItemSchema.safeParse(body));
    return this.repo.createMenuItem(toActor(ctx), input);
  }

  updateMenuItem(ctx: AuthorizationContext, itemId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    const input = parseOrThrow(updateMenuItemSchema.safeParse(body));
    return this.repo.updateMenuItem(toActor(ctx), itemId, input);
  }

  updateItemAvailability(ctx: AuthorizationContext, itemId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    const input = parseOrThrow(updateItemAvailabilitySchema.safeParse(body));
    return this.repo.updateItemAvailability(toActor(ctx), itemId, input);
  }

  deleteMenuItem(ctx: AuthorizationContext, itemId: string) {
    assertUuid(itemId, 'Menu item');
    return this.repo.deleteMenuItem(toActor(ctx), itemId);
  }

  // Outlet overrides
  upsertOutletItemOverride(ctx: AuthorizationContext, itemId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    const input = parseOrThrow(upsertOutletItemOverrideSchema.safeParse(body));
    return this.repo.upsertOutletItemOverride(toOutletActor(ctx), itemId, input);
  }

  deleteOutletItemOverride(ctx: AuthorizationContext, itemId: string) {
    assertUuid(itemId, 'Menu item');
    return this.repo.deleteOutletItemOverride(toOutletActor(ctx), itemId);
  }

  // Variants
  createVariant(ctx: AuthorizationContext, itemId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    const input = parseOrThrow(createItemVariantSchema.safeParse(body));
    return this.repo.createVariant(toActor(ctx), itemId, input);
  }

  updateVariant(ctx: AuthorizationContext, itemId: string, variantId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    assertUuid(variantId, 'Variant');
    const input = parseOrThrow(updateItemVariantSchema.safeParse(body));
    return this.repo.updateVariant(toActor(ctx), itemId, variantId, input);
  }

  deleteVariant(ctx: AuthorizationContext, itemId: string, variantId: string) {
    assertUuid(itemId, 'Menu item');
    assertUuid(variantId, 'Variant');
    return this.repo.deleteVariant(toActor(ctx), itemId, variantId);
  }

  // Modifier groups & modifiers
  listModifierGroups(ctx: AuthorizationContext) {
    return this.repo.listModifierGroups(ctx.organization.id);
  }

  createModifierGroup(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createModifierGroupSchema.safeParse(body));
    return this.repo.createModifierGroup(toActor(ctx), input);
  }

  updateModifierGroup(ctx: AuthorizationContext, groupId: string, body: unknown) {
    assertUuid(groupId, 'Modifier group');
    const input = parseOrThrow(updateModifierGroupSchema.safeParse(body));
    return this.repo.updateModifierGroup(toActor(ctx), groupId, input);
  }

  deleteModifierGroup(ctx: AuthorizationContext, groupId: string) {
    assertUuid(groupId, 'Modifier group');
    return this.repo.deleteModifierGroup(toActor(ctx), groupId);
  }

  createModifier(ctx: AuthorizationContext, groupId: string, body: unknown) {
    assertUuid(groupId, 'Modifier group');
    const input = parseOrThrow(createModifierSchema.safeParse(body));
    return this.repo.createModifier(toActor(ctx), groupId, input);
  }

  updateModifier(ctx: AuthorizationContext, groupId: string, modifierId: string, body: unknown) {
    assertUuid(groupId, 'Modifier group');
    assertUuid(modifierId, 'Modifier');
    const input = parseOrThrow(updateModifierSchema.safeParse(body));
    return this.repo.updateModifier(toActor(ctx), groupId, modifierId, input);
  }

  deleteModifier(ctx: AuthorizationContext, groupId: string, modifierId: string) {
    assertUuid(groupId, 'Modifier group');
    assertUuid(modifierId, 'Modifier');
    return this.repo.deleteModifier(toActor(ctx), groupId, modifierId);
  }

  attachModifierGroupToItem(ctx: AuthorizationContext, itemId: string, body: unknown) {
    assertUuid(itemId, 'Menu item');
    const input = parseOrThrow(attachModifierGroupSchema.safeParse(body));
    return this.repo.attachModifierGroupToItem(toActor(ctx), itemId, input);
  }

  detachModifierGroupFromItem(ctx: AuthorizationContext, itemId: string, groupId: string) {
    assertUuid(itemId, 'Menu item');
    assertUuid(groupId, 'Modifier group');
    return this.repo.detachModifierGroupFromItem(toActor(ctx), itemId, groupId);
  }
}
