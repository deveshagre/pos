import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@pos/permissions';
import type { AuthorizationContext } from '../authorization/authorization.types';
import {
  RequireOrgAccess,
  RequireOutletAccess,
  RequirePermissions,
} from '../authorization/decorators/authorization.decorators';
import { CurrentAuthContext } from '../authorization/decorators/current-auth-context.decorator';
import { MenuService } from './menu.service';

@Controller('organizations/:organizationId')
export class MenuController {
  constructor(@Inject(MenuService) private readonly menuService: MenuService) {}

  // ---- Outlet Menus ----

  @Get('outlets/:outletId/menus')
  @RequireOutletAccess()
  listMenus(@CurrentAuthContext() ctx: AuthorizationContext) {
    return this.menuService.listMenus(ctx);
  }

  @Patch('outlets/:outletId/menus/reorder')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  reorderMenus(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.menuService.reorderMenus(ctx, body);
  }

  @Get('outlets/:outletId/menus/:menuId')
  @RequireOutletAccess()
  getMenuDetail(@CurrentAuthContext() ctx: AuthorizationContext, @Param('menuId') menuId: string) {
    return this.menuService.getMenuDetail(ctx, menuId);
  }

  @Post('outlets/:outletId/menus')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createMenu(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.menuService.createMenu(ctx, body);
  }

  @Patch('outlets/:outletId/menus/:menuId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateMenu(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateMenu(ctx, menuId, body);
  }

  @Delete('outlets/:outletId/menus/:menuId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteMenu(@CurrentAuthContext() ctx: AuthorizationContext, @Param('menuId') menuId: string) {
    return this.menuService.deleteMenu(ctx, menuId);
  }

  // ---- Categories & Subcategories ----

  @Patch('outlets/:outletId/menus/:menuId/categories/reorder')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  reorderCategories(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.reorderCategories(ctx, menuId, body);
  }

  @Post('outlets/:outletId/menus/:menuId/categories')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createCategory(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.createCategory(ctx, menuId, body);
  }

  @Patch('outlets/:outletId/menus/:menuId/categories/:categoryId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateCategory(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Param('categoryId') categoryId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateCategory(ctx, menuId, categoryId, body);
  }

  @Delete('outlets/:outletId/menus/:menuId/categories/:categoryId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteCategory(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Param('categoryId') categoryId: string,
  ) {
    return this.menuService.deleteCategory(ctx, menuId, categoryId);
  }

  @Patch('outlets/:outletId/menus/:menuId/categories/:categoryId/items/reorder')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  reorderCategoryItems(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Param('categoryId') categoryId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.reorderCategoryItems(ctx, menuId, categoryId, body);
  }

  @Post('outlets/:outletId/menus/:menuId/categories/:categoryId/items')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  attachItemToCategory(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Param('categoryId') categoryId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.attachItemToCategory(ctx, menuId, categoryId, body);
  }

  @Delete('outlets/:outletId/menus/:menuId/categories/:categoryId/items/:menuItemId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  detachItemFromCategory(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('menuId') menuId: string,
    @Param('categoryId') categoryId: string,
    @Param('menuItemId') menuItemId: string,
  ) {
    return this.menuService.detachItemFromCategory(ctx, menuId, categoryId, menuItemId);
  }

  // ---- Outlet-specific pricing & availability overrides ----

  @Put('outlets/:outletId/menu-items/:itemId/override')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  upsertOutletItemOverride(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.upsertOutletItemOverride(ctx, itemId, body);
  }

  @Delete('outlets/:outletId/menu-items/:itemId/override')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteOutletItemOverride(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
  ) {
    return this.menuService.deleteOutletItemOverride(ctx, itemId);
  }

  // ---- Menu Items ----

  @Get('menu-items')
  @RequireOrgAccess()
  listMenuItems(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.menuService.listMenuItems(ctx, query);
  }

  @Get('menu-items/:itemId')
  @RequireOrgAccess()
  getMenuItemDetail(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
  ) {
    return this.menuService.getMenuItemDetail(ctx, itemId);
  }

  @Post('menu-items')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createMenuItem(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.menuService.createMenuItem(ctx, body);
  }

  @Patch('menu-items/:itemId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateMenuItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateMenuItem(ctx, itemId, body);
  }

  @Patch('menu-items/:itemId/availability')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateItemAvailability(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateItemAvailability(ctx, itemId, body);
  }

  @Delete('menu-items/:itemId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteMenuItem(@CurrentAuthContext() ctx: AuthorizationContext, @Param('itemId') itemId: string) {
    return this.menuService.deleteMenuItem(ctx, itemId);
  }

  // ---- Variants / Sizes ----

  @Post('menu-items/:itemId/variants')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createVariant(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.createVariant(ctx, itemId, body);
  }

  @Patch('menu-items/:itemId/variants/:variantId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateVariant(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Param('variantId') variantId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateVariant(ctx, itemId, variantId, body);
  }

  @Delete('menu-items/:itemId/variants/:variantId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteVariant(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Param('variantId') variantId: string,
  ) {
    return this.menuService.deleteVariant(ctx, itemId, variantId);
  }

  // ---- Modifier Groups & Modifiers ----

  @Get('modifier-groups')
  @RequireOrgAccess()
  listModifierGroups(@CurrentAuthContext() ctx: AuthorizationContext) {
    return this.menuService.listModifierGroups(ctx);
  }

  @Post('modifier-groups')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createModifierGroup(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.menuService.createModifierGroup(ctx, body);
  }

  @Patch('modifier-groups/:groupId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateModifierGroup(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('groupId') groupId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateModifierGroup(ctx, groupId, body);
  }

  @Delete('modifier-groups/:groupId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteModifierGroup(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('groupId') groupId: string,
  ) {
    return this.menuService.deleteModifierGroup(ctx, groupId);
  }

  @Post('modifier-groups/:groupId/modifiers')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  createModifier(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('groupId') groupId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.createModifier(ctx, groupId, body);
  }

  @Patch('modifier-groups/:groupId/modifiers/:modifierId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  updateModifier(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('groupId') groupId: string,
    @Param('modifierId') modifierId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.updateModifier(ctx, groupId, modifierId, body);
  }

  @Delete('modifier-groups/:groupId/modifiers/:modifierId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  deleteModifier(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('groupId') groupId: string,
    @Param('modifierId') modifierId: string,
  ) {
    return this.menuService.deleteModifier(ctx, groupId, modifierId);
  }

  @Post('menu-items/:itemId/modifier-groups')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  attachModifierGroupToItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.menuService.attachModifierGroupToItem(ctx, itemId, body);
  }

  @Delete('menu-items/:itemId/modifier-groups/:groupId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.MENU_MANAGE)
  detachModifierGroupFromItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('itemId') itemId: string,
    @Param('groupId') groupId: string,
  ) {
    return this.menuService.detachModifierGroupFromItem(ctx, itemId, groupId);
  }
}
