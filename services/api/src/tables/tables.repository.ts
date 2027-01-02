import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, schema } from '@pos/database';
import type {
  CreateDiningTableInput,
  CreateFloorInput,
  ListDiningTablesQuery,
  ReorderInput,
  UpdateDiningTableInput,
  UpdateDiningTableStatusInput,
  UpdateFloorInput,
} from '@pos/validation';
import { DatabaseService } from '../database/database.service';
import type { DiningTableSummary, FloorSummary, OutletActorContext } from './tables.types';

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23505' || pgErr.cause?.code === '23505';
}

const floorColumns = {
  id: schema.floors.id,
  organizationId: schema.floors.organizationId,
  outletId: schema.floors.outletId,
  name: schema.floors.name,
  slug: schema.floors.slug,
  description: schema.floors.description,
  isActive: schema.floors.isActive,
  displayOrder: schema.floors.displayOrder,
};

const tableColumns = {
  id: schema.diningTables.id,
  organizationId: schema.diningTables.organizationId,
  outletId: schema.diningTables.outletId,
  floorId: schema.diningTables.floorId,
  tableNumber: schema.diningTables.tableNumber,
  name: schema.diningTables.name,
  capacity: schema.diningTables.capacity,
  status: schema.diningTables.status,
  description: schema.diningTables.description,
  qrCodeIdentifier: schema.diningTables.qrCodeIdentifier,
  isActive: schema.diningTables.isActive,
  displayOrder: schema.diningTables.displayOrder,
};

@Injectable()
export class DrizzleTablesRepository {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  // ---- Floors ----

  async listFloors(
    organizationId: string,
    outletId: string,
    includeTables: boolean,
  ): Promise<FloorSummary[]> {
    const floorRows = await this.databaseService.db
      .select(floorColumns)
      .from(schema.floors)
      .where(
        and(eq(schema.floors.organizationId, organizationId), eq(schema.floors.outletId, outletId)),
      )
      .orderBy(asc(schema.floors.displayOrder), asc(schema.floors.name));

    if (!includeTables || floorRows.length === 0) {
      return floorRows;
    }

    const tableRows = await this.databaseService.db
      .select(tableColumns)
      .from(schema.diningTables)
      .where(
        and(
          eq(schema.diningTables.organizationId, organizationId),
          eq(schema.diningTables.outletId, outletId),
          inArray(
            schema.diningTables.floorId,
            floorRows.map((f) => f.id),
          ),
        ),
      )
      .orderBy(asc(schema.diningTables.displayOrder), asc(schema.diningTables.tableNumber));

    const tablesByFloor = new Map<string, DiningTableSummary[]>();
    for (const table of tableRows) {
      const list = tablesByFloor.get(table.floorId) ?? [];
      list.push(table);
      tablesByFloor.set(table.floorId, list);
    }

    return floorRows.map((floor) => ({
      ...floor,
      tables: tablesByFloor.get(floor.id) ?? [],
    }));
  }

  async getFloorById(
    organizationId: string,
    outletId: string,
    floorId: string,
  ): Promise<FloorSummary> {
    const [floor] = await this.databaseService.db
      .select(floorColumns)
      .from(schema.floors)
      .where(
        and(
          eq(schema.floors.id, floorId),
          eq(schema.floors.organizationId, organizationId),
          eq(schema.floors.outletId, outletId),
        ),
      )
      .limit(1);

    if (!floor) throw new NotFoundException('Floor not found.');

    const tables = await this.databaseService.db
      .select(tableColumns)
      .from(schema.diningTables)
      .where(
        and(
          eq(schema.diningTables.floorId, floorId),
          eq(schema.diningTables.organizationId, organizationId),
          eq(schema.diningTables.outletId, outletId),
        ),
      )
      .orderBy(asc(schema.diningTables.displayOrder), asc(schema.diningTables.tableNumber));

    return { ...floor, tables };
  }

  async createFloor(actor: OutletActorContext, input: CreateFloorInput): Promise<FloorSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [floor] = await tx
          .insert(schema.floors)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            isActive: input.isActive,
            displayOrder: input.displayOrder,
          })
          .returning(floorColumns);

        if (!floor) throw new Error('Failed to create floor.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'floor.created',
          entityType: 'floor',
          entityId: floor.id,
          metadata: { slug: floor.slug, name: floor.name },
        });

        return { ...floor, tables: [] };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          `Floor with slug "${input.slug}" already exists in this outlet.`,
        );
      }
      throw err;
    }
  }

  updateFloor(
    actor: OutletActorContext,
    floorId: string,
    input: UpdateFloorInput,
  ): Promise<FloorSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.floors)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.floors.id, floorId),
            eq(schema.floors.organizationId, actor.organizationId),
            eq(schema.floors.outletId, actor.outletId),
          ),
        )
        .returning(floorColumns);

      if (!updated) throw new NotFoundException('Floor not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'floor.updated',
        entityType: 'floor',
        entityId: floorId,
        metadata: { updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }

  deleteFloor(actor: OutletActorContext, floorId: string): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [existingTable] = await tx
        .select({ id: schema.diningTables.id })
        .from(schema.diningTables)
        .where(
          and(
            eq(schema.diningTables.floorId, floorId),
            eq(schema.diningTables.organizationId, actor.organizationId),
            eq(schema.diningTables.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (existingTable) {
        throw new ConflictException(
          'Cannot delete floor while tables are assigned to it. Move or delete tables first.',
        );
      }

      const [deleted] = await tx
        .delete(schema.floors)
        .where(
          and(
            eq(schema.floors.id, floorId),
            eq(schema.floors.organizationId, actor.organizationId),
            eq(schema.floors.outletId, actor.outletId),
          ),
        )
        .returning({ id: schema.floors.id, slug: schema.floors.slug });

      if (!deleted) throw new NotFoundException('Floor not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'floor.deleted',
        entityType: 'floor',
        entityId: floorId,
        metadata: { slug: deleted.slug },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  reorderFloors(actor: OutletActorContext, input: ReorderInput): Promise<{ updated: number }> {
    return this.databaseService.db.transaction(async (tx) => {
      const ids = input.items.map((i) => i.id);
      const existing = await tx
        .select({ id: schema.floors.id })
        .from(schema.floors)
        .where(
          and(
            eq(schema.floors.organizationId, actor.organizationId),
            eq(schema.floors.outletId, actor.outletId),
            inArray(schema.floors.id, ids),
          ),
        );

      if (existing.length !== ids.length) {
        throw new NotFoundException('One or more floors were not found in this outlet.');
      }

      for (const item of input.items) {
        await tx
          .update(schema.floors)
          .set({ displayOrder: item.displayOrder, updatedAt: new Date() })
          .where(
            and(
              eq(schema.floors.id, item.id),
              eq(schema.floors.organizationId, actor.organizationId),
              eq(schema.floors.outletId, actor.outletId),
            ),
          );
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'floors.reordered',
        entityType: 'floor',
        metadata: { count: input.items.length },
      });

      return { updated: input.items.length };
    });
  }

  // ---- Dining Tables ----

  listTables(
    organizationId: string,
    outletId: string,
    query: ListDiningTablesQuery,
  ): Promise<DiningTableSummary[]> {
    const conditions = [
      eq(schema.diningTables.organizationId, organizationId),
      eq(schema.diningTables.outletId, outletId),
    ];

    if (query.floorId) conditions.push(eq(schema.diningTables.floorId, query.floorId));
    if (query.status) conditions.push(eq(schema.diningTables.status, query.status));
    if (query.isActive !== undefined) {
      conditions.push(eq(schema.diningTables.isActive, query.isActive));
    }

    return this.databaseService.db
      .select(tableColumns)
      .from(schema.diningTables)
      .where(and(...conditions))
      .orderBy(asc(schema.diningTables.displayOrder), asc(schema.diningTables.tableNumber));
  }

  async getTableById(
    organizationId: string,
    outletId: string,
    tableId: string,
  ): Promise<DiningTableSummary> {
    const [table] = await this.databaseService.db
      .select(tableColumns)
      .from(schema.diningTables)
      .where(
        and(
          eq(schema.diningTables.id, tableId),
          eq(schema.diningTables.organizationId, organizationId),
          eq(schema.diningTables.outletId, outletId),
        ),
      )
      .limit(1);

    if (!table) throw new NotFoundException('Table not found.');
    return table;
  }

  async createTable(
    actor: OutletActorContext,
    input: CreateDiningTableInput,
  ): Promise<DiningTableSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [floor] = await tx
          .select({ id: schema.floors.id })
          .from(schema.floors)
          .where(
            and(
              eq(schema.floors.id, input.floorId),
              eq(schema.floors.organizationId, actor.organizationId),
              eq(schema.floors.outletId, actor.outletId),
            ),
          )
          .limit(1);

        if (!floor) {
          throw new NotFoundException('Floor not found in this outlet.');
        }

        const [table] = await tx
          .insert(schema.diningTables)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            floorId: input.floorId,
            tableNumber: input.tableNumber,
            name: input.name ?? null,
            capacity: input.capacity,
            status: input.status,
            description: input.description ?? null,
            qrCodeIdentifier: input.qrCodeIdentifier ?? null,
            isActive: input.isActive,
            displayOrder: input.displayOrder,
          })
          .returning(tableColumns);

        if (!table) throw new Error('Failed to create table.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'table.created',
          entityType: 'dining_table',
          entityId: table.id,
          metadata: {
            floorId: table.floorId,
            tableNumber: table.tableNumber,
            capacity: table.capacity,
            qrCodeIdentifier: table.qrCodeIdentifier,
          },
        });

        return table;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          'Table number already exists in this outlet or QR code identifier is already in use.',
        );
      }
      throw err;
    }
  }

  async updateTable(
    actor: OutletActorContext,
    tableId: string,
    input: UpdateDiningTableInput,
  ): Promise<DiningTableSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        if (input.floorId !== undefined) {
          const [targetFloor] = await tx
            .select({ id: schema.floors.id })
            .from(schema.floors)
            .where(
              and(
                eq(schema.floors.id, input.floorId),
                eq(schema.floors.organizationId, actor.organizationId),
                eq(schema.floors.outletId, actor.outletId),
              ),
            )
            .limit(1);

          if (!targetFloor) {
            throw new NotFoundException('Target floor not found in this outlet.');
          }
        }

        const [updated] = await tx
          .update(schema.diningTables)
          .set({
            ...(input.floorId !== undefined ? { floorId: input.floorId } : {}),
            ...(input.tableNumber !== undefined ? { tableNumber: input.tableNumber } : {}),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.qrCodeIdentifier !== undefined
              ? { qrCodeIdentifier: input.qrCodeIdentifier }
              : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.diningTables.id, tableId),
              eq(schema.diningTables.organizationId, actor.organizationId),
              eq(schema.diningTables.outletId, actor.outletId),
            ),
          )
          .returning(tableColumns);

        if (!updated) throw new NotFoundException('Table not found.');

        await tx.insert(schema.auditLogs).values({
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          actorUserId: actor.userId,
          actorEmployeeId: actor.employeeId,
          action: 'table.updated',
          entityType: 'dining_table',
          entityId: tableId,
          metadata: { updatedFields: Object.keys(input) },
        });

        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          'Table number already exists in this outlet or QR code identifier is already in use.',
        );
      }
      throw err;
    }
  }

  updateTableStatus(
    actor: OutletActorContext,
    tableId: string,
    input: UpdateDiningTableStatusInput,
  ): Promise<DiningTableSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: schema.diningTables.id, status: schema.diningTables.status })
        .from(schema.diningTables)
        .where(
          and(
            eq(schema.diningTables.id, tableId),
            eq(schema.diningTables.organizationId, actor.organizationId),
            eq(schema.diningTables.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (!existing) throw new NotFoundException('Table not found.');

      const [updated] = await tx
        .update(schema.diningTables)
        .set({ status: input.status, updatedAt: new Date() })
        .where(
          and(
            eq(schema.diningTables.id, tableId),
            eq(schema.diningTables.organizationId, actor.organizationId),
            eq(schema.diningTables.outletId, actor.outletId),
          ),
        )
        .returning(tableColumns);

      if (!updated) throw new NotFoundException('Table not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'table.status_updated',
        entityType: 'dining_table',
        entityId: tableId,
        metadata: { previousStatus: existing.status, newStatus: input.status },
      });

      return updated;
    });
  }

  deleteTable(actor: OutletActorContext, tableId: string): Promise<{ deleted: true; id: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.diningTables)
        .where(
          and(
            eq(schema.diningTables.id, tableId),
            eq(schema.diningTables.organizationId, actor.organizationId),
            eq(schema.diningTables.outletId, actor.outletId),
          ),
        )
        .returning({ id: schema.diningTables.id, tableNumber: schema.diningTables.tableNumber });

      if (!deleted) throw new NotFoundException('Table not found.');

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'table.deleted',
        entityType: 'dining_table',
        entityId: tableId,
        metadata: { tableNumber: deleted.tableNumber },
      });

      return { deleted: true, id: deleted.id };
    });
  }

  reorderTables(actor: OutletActorContext, input: ReorderInput): Promise<{ updated: number }> {
    return this.databaseService.db.transaction(async (tx) => {
      const ids = input.items.map((i) => i.id);
      const existing = await tx
        .select({ id: schema.diningTables.id })
        .from(schema.diningTables)
        .where(
          and(
            eq(schema.diningTables.organizationId, actor.organizationId),
            eq(schema.diningTables.outletId, actor.outletId),
            inArray(schema.diningTables.id, ids),
          ),
        );

      if (existing.length !== ids.length) {
        throw new NotFoundException('One or more tables were not found in this outlet.');
      }

      for (const item of input.items) {
        await tx
          .update(schema.diningTables)
          .set({ displayOrder: item.displayOrder, updatedAt: new Date() })
          .where(
            and(
              eq(schema.diningTables.id, item.id),
              eq(schema.diningTables.organizationId, actor.organizationId),
              eq(schema.diningTables.outletId, actor.outletId),
            ),
          );
      }

      await tx.insert(schema.auditLogs).values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        actorUserId: actor.userId,
        actorEmployeeId: actor.employeeId,
        action: 'tables.reordered',
        entityType: 'dining_table',
        metadata: { count: input.items.length },
      });

      return { updated: input.items.length };
    });
  }
}
