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
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@pos/permissions';
import type { AuthorizationContext } from '../authorization/authorization.types';
import {
  RequireOutletAccess,
  RequirePermissions,
} from '../authorization/decorators/authorization.decorators';
import { CurrentAuthContext } from '../authorization/decorators/current-auth-context.decorator';
import { TablesService } from './tables.service';

@Controller('organizations/:organizationId/outlets/:outletId')
export class TablesController {
  constructor(@Inject(TablesService) private readonly tablesService: TablesService) {}

  // ---- Floors ----

  @Get('floors')
  @RequireOutletAccess()
  listFloors(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.tablesService.listFloors(ctx, query);
  }

  @Patch('floors/reorder')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  reorderFloors(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.tablesService.reorderFloors(ctx, body);
  }

  @Get('floors/:floorId')
  @RequireOutletAccess()
  getFloorById(@CurrentAuthContext() ctx: AuthorizationContext, @Param('floorId') floorId: string) {
    return this.tablesService.getFloorById(ctx, floorId);
  }

  @Post('floors')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  createFloor(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.tablesService.createFloor(ctx, body);
  }

  @Patch('floors/:floorId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  updateFloor(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('floorId') floorId: string,
    @Body() body: unknown,
  ) {
    return this.tablesService.updateFloor(ctx, floorId, body);
  }

  @Delete('floors/:floorId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  deleteFloor(@CurrentAuthContext() ctx: AuthorizationContext, @Param('floorId') floorId: string) {
    return this.tablesService.deleteFloor(ctx, floorId);
  }

  // ---- Dining Tables ----

  @Get('tables')
  @RequireOutletAccess()
  listTables(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.tablesService.listTables(ctx, query);
  }

  @Patch('tables/reorder')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  reorderTables(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.tablesService.reorderTables(ctx, body);
  }

  @Get('tables/:tableId')
  @RequireOutletAccess()
  getTableById(@CurrentAuthContext() ctx: AuthorizationContext, @Param('tableId') tableId: string) {
    return this.tablesService.getTableById(ctx, tableId);
  }

  @Post('tables')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  createTable(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.tablesService.createTable(ctx, body);
  }

  @Patch('tables/:tableId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  updateTable(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('tableId') tableId: string,
    @Body() body: unknown,
  ) {
    return this.tablesService.updateTable(ctx, tableId, body);
  }

  @Patch('tables/:tableId/status')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  updateTableStatus(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('tableId') tableId: string,
    @Body() body: unknown,
  ) {
    return this.tablesService.updateTableStatus(ctx, tableId, body);
  }

  @Delete('tables/:tableId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.TABLES_MANAGE)
  deleteTable(@CurrentAuthContext() ctx: AuthorizationContext, @Param('tableId') tableId: string) {
    return this.tablesService.deleteTable(ctx, tableId);
  }
}
