import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  createDiningTableSchema,
  createFloorSchema,
  listDiningTablesQuerySchema,
  listFloorsQuerySchema,
  reorderSchema,
  updateDiningTableSchema,
  updateDiningTableStatusSchema,
  updateFloorSchema,
} from '@pos/validation';
import { isUuid } from '../authorization/authorization.service';
import type { AuthorizationContext } from '../authorization/authorization.types';
import { DrizzleTablesRepository } from './tables.repository';
import type { OutletActorContext } from './tables.types';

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
export class TablesService {
  constructor(@Inject(DrizzleTablesRepository) private readonly repo: DrizzleTablesRepository) {}

  // Floors
  listFloors(ctx: AuthorizationContext, rawQuery: unknown) {
    const query = parseOrThrow(listFloorsQuerySchema.safeParse(rawQuery));
    const actor = toOutletActor(ctx);
    return this.repo.listFloors(actor.organizationId, actor.outletId, query.includeTables);
  }

  getFloorById(ctx: AuthorizationContext, floorId: string) {
    assertUuid(floorId, 'Floor');
    const actor = toOutletActor(ctx);
    return this.repo.getFloorById(actor.organizationId, actor.outletId, floorId);
  }

  createFloor(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createFloorSchema.safeParse(body));
    return this.repo.createFloor(toOutletActor(ctx), input);
  }

  updateFloor(ctx: AuthorizationContext, floorId: string, body: unknown) {
    assertUuid(floorId, 'Floor');
    const input = parseOrThrow(updateFloorSchema.safeParse(body));
    return this.repo.updateFloor(toOutletActor(ctx), floorId, input);
  }

  deleteFloor(ctx: AuthorizationContext, floorId: string) {
    assertUuid(floorId, 'Floor');
    return this.repo.deleteFloor(toOutletActor(ctx), floorId);
  }

  reorderFloors(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(reorderSchema.safeParse(body));
    return this.repo.reorderFloors(toOutletActor(ctx), input);
  }

  // Tables
  listTables(ctx: AuthorizationContext, rawQuery: unknown) {
    const query = parseOrThrow(listDiningTablesQuerySchema.safeParse(rawQuery));
    const actor = toOutletActor(ctx);
    return this.repo.listTables(actor.organizationId, actor.outletId, query);
  }

  getTableById(ctx: AuthorizationContext, tableId: string) {
    assertUuid(tableId, 'Table');
    const actor = toOutletActor(ctx);
    return this.repo.getTableById(actor.organizationId, actor.outletId, tableId);
  }

  createTable(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createDiningTableSchema.safeParse(body));
    return this.repo.createTable(toOutletActor(ctx), input);
  }

  updateTable(ctx: AuthorizationContext, tableId: string, body: unknown) {
    assertUuid(tableId, 'Table');
    const input = parseOrThrow(updateDiningTableSchema.safeParse(body));
    return this.repo.updateTable(toOutletActor(ctx), tableId, input);
  }

  updateTableStatus(ctx: AuthorizationContext, tableId: string, body: unknown) {
    assertUuid(tableId, 'Table');
    const input = parseOrThrow(updateDiningTableStatusSchema.safeParse(body));
    return this.repo.updateTableStatus(toOutletActor(ctx), tableId, input);
  }

  deleteTable(ctx: AuthorizationContext, tableId: string) {
    assertUuid(tableId, 'Table');
    return this.repo.deleteTable(toOutletActor(ctx), tableId);
  }

  reorderTables(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(reorderSchema.safeParse(body));
    return this.repo.reorderTables(toOutletActor(ctx), input);
  }
}
