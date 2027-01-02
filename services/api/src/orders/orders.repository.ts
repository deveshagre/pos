import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, schema, sql } from '@pos/database';
import type {
  CreateOrderInput,
  GenerateKotInput,
  ListOrdersQuery,
  OrderItemInput,
  UpdateKotItemStatusInput,
  UpdateOrderItemInput,
  UpdateOrderStatusInput,
} from '@pos/validation';
import { DatabaseService } from '../database/database.service';
import { ORDER_EVENT_PUBLISHER } from './order-events.service';
import type {
  KotItemStatus,
  KotItemSummary,
  KotStatus,
  KotSummary,
  OrderDetail,
  OrderEventPublisher,
  OrderEventSummary,
  OrderItemModifierSnapshot,
  OrderItemSummary,
  OrderRealtimeEvent,
  OrderStatus,
  OrderSummary,
  OutletActorContext,
} from './orders.types';

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: ['placed', 'cancelled'],
  placed: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

const ACTIVE_TABLE_STATUSES: OrderStatus[] = ['placed', 'preparing', 'ready', 'served'];

function computeLineTotals(
  unitPriceMinor: number,
  modifiersTotalMinor: number,
  quantity: number,
  taxRateBps: number,
) {
  const lineSubtotalMinor = (unitPriceMinor + modifiersTotalMinor) * quantity;
  const lineTaxMinor = Math.round((lineSubtotalMinor * taxRateBps) / 10_000);
  const lineTotalMinor = lineSubtotalMinor + lineTaxMinor;
  return { lineSubtotalMinor, lineTaxMinor, lineTotalMinor };
}

function rollUpKotStatus(statuses: KotItemStatus[]): KotStatus {
  if (statuses.length === 0) return 'pending';
  if (statuses.every((s) => s === 'cancelled')) return 'cancelled';
  const active = statuses.filter((s) => s !== 'cancelled');
  if (active.every((s) => s === 'served')) return 'served';
  if (active.every((s) => s === 'ready' || s === 'served')) return 'ready';
  if (active.some((s) => s === 'preparing' || s === 'ready' || s === 'served')) return 'preparing';
  return 'pending';
}

function formatOrderSummary(row: typeof schema.orders.$inferSelect): OrderSummary {
  return {
    id: row.id,
    organizationId: row.organizationId,
    outletId: row.outletId,
    tableId: row.tableId,
    orderNumber: row.orderNumber,
    orderType: row.orderType,
    status: row.status,
    currency: row.currency,
    subtotalMinor: row.subtotalMinor,
    taxMinor: row.taxMinor,
    totalMinor: row.totalMinor,
    guestCount: row.guestCount,
    notes: row.notes,
    createdByEmployeeId: row.createdByEmployeeId,
    placedAt: row.placedAt ? row.placedAt.toISOString() : null,
    servedAt: row.servedAt ? row.servedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelledReason: row.cancelledReason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23505' || pgErr.cause?.code === '23505';
}

type DbTx = Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0];

@Injectable()
export class DrizzleOrdersRepository {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(ORDER_EVENT_PUBLISHER) private readonly eventPublisher: OrderEventPublisher,
  ) {}

  private emit(events: OrderRealtimeEvent[]): void {
    for (const event of events) {
      this.eventPublisher.publish(event);
    }
  }

  // ---- Reads ----

  async listOrders(
    organizationId: string,
    outletId: string,
    query: ListOrdersQuery,
  ): Promise<OrderSummary[]> {
    const conditions = [
      eq(schema.orders.organizationId, organizationId),
      eq(schema.orders.outletId, outletId),
    ];
    if (query.status) conditions.push(eq(schema.orders.status, query.status));
    if (query.orderType) conditions.push(eq(schema.orders.orderType, query.orderType));
    if (query.tableId) conditions.push(eq(schema.orders.tableId, query.tableId));

    const rows = await this.databaseService.db
      .select()
      .from(schema.orders)
      .where(and(...conditions))
      .orderBy(desc(schema.orders.createdAt));

    return rows.map(formatOrderSummary);
  }

  async getOrderDetail(
    organizationId: string,
    outletId: string,
    orderId: string,
  ): Promise<OrderDetail> {
    const [orderRow] = await this.databaseService.db
      .select()
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.id, orderId),
          eq(schema.orders.organizationId, organizationId),
          eq(schema.orders.outletId, outletId),
        ),
      )
      .limit(1);

    if (!orderRow) throw new NotFoundException('Order not found.');

    const itemRows = await this.databaseService.db
      .select()
      .from(schema.orderItems)
      .where(
        and(
          eq(schema.orderItems.orderId, orderId),
          eq(schema.orderItems.organizationId, organizationId),
          eq(schema.orderItems.outletId, outletId),
        ),
      )
      .orderBy(asc(schema.orderItems.createdAt));

    const modRows =
      itemRows.length === 0
        ? []
        : await this.databaseService.db
            .select()
            .from(schema.orderItemModifiers)
            .where(
              and(
                eq(schema.orderItemModifiers.organizationId, organizationId),
                inArray(
                  schema.orderItemModifiers.orderItemId,
                  itemRows.map((i) => i.id),
                ),
              ),
            );

    const modsByItem = new Map<string, OrderItemModifierSnapshot[]>();
    for (const m of modRows) {
      const list = modsByItem.get(m.orderItemId) ?? [];
      list.push({
        id: m.id,
        modifierId: m.modifierId,
        modifierGroupNameSnapshot: m.modifierGroupNameSnapshot,
        modifierNameSnapshot: m.modifierNameSnapshot,
        priceMinorSnapshot: m.priceMinorSnapshot,
      });
      modsByItem.set(m.orderItemId, list);
    }

    const itemById = new Map(itemRows.map((i) => [i.id, i]));
    const items: OrderItemSummary[] = itemRows.map((row) => ({
      id: row.id,
      orderId: row.orderId,
      menuItemId: row.menuItemId,
      variantId: row.variantId,
      itemNameSnapshot: row.itemNameSnapshot,
      variantNameSnapshot: row.variantNameSnapshot,
      unitPriceMinor: row.unitPriceMinor,
      modifiersTotalMinor: row.modifiersTotalMinor,
      taxRateBpsSnapshot: row.taxRateBpsSnapshot,
      quantity: row.quantity,
      lineSubtotalMinor: row.lineSubtotalMinor,
      lineTaxMinor: row.lineTaxMinor,
      lineTotalMinor: row.lineTotalMinor,
      specialInstructions: row.specialInstructions,
      isSentToKitchen: row.isSentToKitchen,
      addedByEmployeeId: row.addedByEmployeeId,
      createdAt: row.createdAt.toISOString(),
      modifiers: modsByItem.get(row.id) ?? [],
    }));

    const kotRows = await this.databaseService.db
      .select()
      .from(schema.kitchenOrderTickets)
      .where(
        and(
          eq(schema.kitchenOrderTickets.orderId, orderId),
          eq(schema.kitchenOrderTickets.organizationId, organizationId),
          eq(schema.kitchenOrderTickets.outletId, outletId),
        ),
      )
      .orderBy(asc(schema.kitchenOrderTickets.ticketNumber));

    const kotItemRows =
      kotRows.length === 0
        ? []
        : await this.databaseService.db
            .select()
            .from(schema.kotItems)
            .where(
              and(
                eq(schema.kotItems.organizationId, organizationId),
                eq(schema.kotItems.outletId, outletId),
                inArray(
                  schema.kotItems.kotId,
                  kotRows.map((k) => k.id),
                ),
              ),
            )
            .orderBy(asc(schema.kotItems.createdAt));

    const kotItemsByKot = new Map<string, KotItemSummary[]>();
    for (const ki of kotItemRows) {
      const orderItem = itemById.get(ki.orderItemId);
      const list = kotItemsByKot.get(ki.kotId) ?? [];
      list.push({
        id: ki.id,
        kotId: ki.kotId,
        orderItemId: ki.orderItemId,
        quantity: ki.quantity,
        status: ki.status,
        notes: ki.notes,
        preparingAt: ki.preparingAt ? ki.preparingAt.toISOString() : null,
        readyAt: ki.readyAt ? ki.readyAt.toISOString() : null,
        servedAt: ki.servedAt ? ki.servedAt.toISOString() : null,
        cancelledAt: ki.cancelledAt ? ki.cancelledAt.toISOString() : null,
        updatedByEmployeeId: ki.updatedByEmployeeId,
        itemNameSnapshot: orderItem?.itemNameSnapshot,
        variantNameSnapshot: orderItem?.variantNameSnapshot,
        specialInstructions: orderItem?.specialInstructions,
      });
      kotItemsByKot.set(ki.kotId, list);
    }

    const kots: KotSummary[] = kotRows.map((k) => ({
      id: k.id,
      organizationId: k.organizationId,
      outletId: k.outletId,
      orderId: k.orderId,
      ticketNumber: k.ticketNumber,
      label: k.label,
      status: k.status,
      createdByEmployeeId: k.createdByEmployeeId,
      preparingAt: k.preparingAt ? k.preparingAt.toISOString() : null,
      readyAt: k.readyAt ? k.readyAt.toISOString() : null,
      servedAt: k.servedAt ? k.servedAt.toISOString() : null,
      cancelledAt: k.cancelledAt ? k.cancelledAt.toISOString() : null,
      createdAt: k.createdAt.toISOString(),
      items: kotItemsByKot.get(k.id) ?? [],
    }));

    const eventRows = await this.databaseService.db
      .select()
      .from(schema.orderEvents)
      .where(
        and(
          eq(schema.orderEvents.orderId, orderId),
          eq(schema.orderEvents.organizationId, organizationId),
          eq(schema.orderEvents.outletId, outletId),
        ),
      )
      .orderBy(asc(schema.orderEvents.createdAt));

    const events: OrderEventSummary[] = eventRows.map((e) => ({
      id: e.id,
      orderId: e.orderId,
      kotId: e.kotId,
      eventType: e.eventType,
      actorEmployeeId: e.actorEmployeeId,
      actorUserId: e.actorUserId,
      payload: e.payload,
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      ...formatOrderSummary(orderRow),
      items,
      kots,
      events,
    };
  }

  async listOutletKots(
    organizationId: string,
    outletId: string,
    status?: KotStatus,
  ): Promise<KotSummary[]> {
    const conditions = [
      eq(schema.kitchenOrderTickets.organizationId, organizationId),
      eq(schema.kitchenOrderTickets.outletId, outletId),
    ];
    if (status) conditions.push(eq(schema.kitchenOrderTickets.status, status));

    const kotRows = await this.databaseService.db
      .select()
      .from(schema.kitchenOrderTickets)
      .where(and(...conditions))
      .orderBy(asc(schema.kitchenOrderTickets.createdAt));

    if (kotRows.length === 0) return [];

    const kotItemRows = await this.databaseService.db
      .select({
        ki: schema.kotItems,
        itemNameSnapshot: schema.orderItems.itemNameSnapshot,
        variantNameSnapshot: schema.orderItems.variantNameSnapshot,
        specialInstructions: schema.orderItems.specialInstructions,
      })
      .from(schema.kotItems)
      .innerJoin(schema.orderItems, eq(schema.orderItems.id, schema.kotItems.orderItemId))
      .where(
        and(
          eq(schema.kotItems.organizationId, organizationId),
          eq(schema.kotItems.outletId, outletId),
          inArray(
            schema.kotItems.kotId,
            kotRows.map((k) => k.id),
          ),
        ),
      )
      .orderBy(asc(schema.kotItems.createdAt));

    const byKot = new Map<string, KotItemSummary[]>();
    for (const row of kotItemRows) {
      const list = byKot.get(row.ki.kotId) ?? [];
      list.push({
        id: row.ki.id,
        kotId: row.ki.kotId,
        orderItemId: row.ki.orderItemId,
        quantity: row.ki.quantity,
        status: row.ki.status,
        notes: row.ki.notes,
        preparingAt: row.ki.preparingAt ? row.ki.preparingAt.toISOString() : null,
        readyAt: row.ki.readyAt ? row.ki.readyAt.toISOString() : null,
        servedAt: row.ki.servedAt ? row.ki.servedAt.toISOString() : null,
        cancelledAt: row.ki.cancelledAt ? row.ki.cancelledAt.toISOString() : null,
        updatedByEmployeeId: row.ki.updatedByEmployeeId,
        itemNameSnapshot: row.itemNameSnapshot,
        variantNameSnapshot: row.variantNameSnapshot,
        specialInstructions: row.specialInstructions,
      });
      byKot.set(row.ki.kotId, list);
    }

    return kotRows.map((k) => ({
      id: k.id,
      organizationId: k.organizationId,
      outletId: k.outletId,
      orderId: k.orderId,
      ticketNumber: k.ticketNumber,
      label: k.label,
      status: k.status,
      createdByEmployeeId: k.createdByEmployeeId,
      preparingAt: k.preparingAt ? k.preparingAt.toISOString() : null,
      readyAt: k.readyAt ? k.readyAt.toISOString() : null,
      servedAt: k.servedAt ? k.servedAt.toISOString() : null,
      cancelledAt: k.cancelledAt ? k.cancelledAt.toISOString() : null,
      createdAt: k.createdAt.toISOString(),
      items: byKot.get(k.id) ?? [],
    }));
  }

  // ---- Mutations ----

  async createOrder(actor: OutletActorContext, input: CreateOrderInput): Promise<OrderDetail> {
    if (input.idempotencyKey) {
      const [existing] = await this.databaseService.db
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.outletId, actor.outletId),
            eq(schema.orders.organizationId, actor.organizationId),
            eq(schema.orders.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (existing) {
        return this.getOrderDetail(actor.organizationId, actor.outletId, existing.id);
      }
    }

    const eventsToEmit: OrderRealtimeEvent[] = [];

    let createdOrderId: string;
    try {
      createdOrderId = await this.databaseService.db.transaction(async (tx) => {
        if (input.tableId) {
          const [table] = await tx
            .select({ id: schema.diningTables.id, status: schema.diningTables.status })
            .from(schema.diningTables)
            .where(
              and(
                eq(schema.diningTables.id, input.tableId),
                eq(schema.diningTables.organizationId, actor.organizationId),
                eq(schema.diningTables.outletId, actor.outletId),
              ),
            )
            .limit(1);

          if (!table) throw new NotFoundException('Table not found in this outlet.');
          if (table.status === 'blocked') {
            throw new ConflictException('Cannot create an order on a blocked table.');
          }
        }

        const [org] = await tx
          .select({ currency: schema.organizations.currency })
          .from(schema.organizations)
          .where(eq(schema.organizations.id, actor.organizationId))
          .limit(1);

        const [seqRow] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.orders)
          .where(eq(schema.orders.outletId, actor.outletId));

        const nextSeq = (seqRow?.count ?? 0) + 1;
        const orderNumber = `ORD-${String(nextSeq).padStart(5, '0')}`;
        const shouldPlace = input.placeImmediately || input.generateKot;
        const initialStatus: OrderStatus = shouldPlace ? 'placed' : 'draft';

        const [order] = await tx
          .insert(schema.orders)
          .values({
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            tableId: input.tableId ?? null,
            orderNumber,
            idempotencyKey: input.idempotencyKey ?? null,
            orderType: input.orderType,
            status: initialStatus,
            currency: org?.currency ?? 'INR',
            guestCount: input.guestCount ?? null,
            notes: input.notes ?? null,
            createdByEmployeeId: actor.employeeId,
            placedAt: shouldPlace ? new Date() : null,
          })
          .returning({ id: schema.orders.id });

        if (!order) throw new Error('Failed to create order.');

        const createdItemIds: string[] = [];
        for (const itemInput of input.items) {
          const itemId = await this.insertOrderItemSnapshot(tx, actor, order.id, itemInput);
          createdItemIds.push(itemId);
        }

        await this.recalculateOrderTotals(tx, order.id);

        if (shouldPlace && input.orderType === 'dine_in' && input.tableId) {
          await tx
            .update(schema.diningTables)
            .set({ status: 'occupied', updatedAt: new Date() })
            .where(
              and(
                eq(schema.diningTables.id, input.tableId),
                eq(schema.diningTables.organizationId, actor.organizationId),
                eq(schema.diningTables.outletId, actor.outletId),
              ),
            );
        }

        await this.recordOrderEvent(tx, actor, order.id, null, 'order.created', {
          orderNumber,
          orderType: input.orderType,
          status: initialStatus,
          itemCount: createdItemIds.length,
        });

        eventsToEmit.push({
          type: 'order.created',
          organizationId: actor.organizationId,
          outletId: actor.outletId,
          orderId: order.id,
          payload: { orderNumber, status: initialStatus },
          occurredAt: new Date().toISOString(),
        });

        if (input.generateKot && createdItemIds.length > 0) {
          const kot = await this.createKotInternal(tx, actor, order.id, {
            orderItemIds: createdItemIds,
            label: 'New Order',
          });
          eventsToEmit.push({
            type: 'kot.created',
            organizationId: actor.organizationId,
            outletId: actor.outletId,
            orderId: order.id,
            kotId: kot.id,
            payload: { ticketNumber: kot.ticketNumber, label: kot.label },
            occurredAt: new Date().toISOString(),
          });
        }

        return order.id;
      });
    } catch (err) {
      if (isUniqueViolation(err) && input.idempotencyKey) {
        const [existing] = await this.databaseService.db
          .select({ id: schema.orders.id })
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.outletId, actor.outletId),
              eq(schema.orders.organizationId, actor.organizationId),
              eq(schema.orders.idempotencyKey, input.idempotencyKey),
            ),
          )
          .limit(1);
        if (existing) {
          return this.getOrderDetail(actor.organizationId, actor.outletId, existing.id);
        }
      }
      if (isUniqueViolation(err)) {
        throw new ConflictException('Duplicate order number or idempotency conflict. Retry.');
      }
      throw err;
    }

    this.emit(eventsToEmit);
    return this.getOrderDetail(actor.organizationId, actor.outletId, createdOrderId);
  }

  async addOrderItem(
    actor: OutletActorContext,
    orderId: string,
    input: OrderItemInput,
  ): Promise<OrderDetail> {
    const eventsToEmit: OrderRealtimeEvent[] = [];

    await this.databaseService.db.transaction(async (tx) => {
      const order = await this.requireOrderForUpdate(tx, actor, orderId);
      if (order.status === 'completed' || order.status === 'cancelled') {
        throw new ConflictException(`Cannot add items to a ${order.status} order.`);
      }

      const itemId = await this.insertOrderItemSnapshot(tx, actor, orderId, input);
      await this.recalculateOrderTotals(tx, orderId);
      await this.recordOrderEvent(tx, actor, orderId, null, 'order.item_added', {
        orderItemId: itemId,
        menuItemId: input.menuItemId,
        quantity: input.quantity,
      });

      eventsToEmit.push({
        type: 'order.item_added',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        payload: { orderItemId: itemId },
        occurredAt: new Date().toISOString(),
      });
    });

    this.emit(eventsToEmit);
    return this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
  }

  async updateOrderItem(
    actor: OutletActorContext,
    orderId: string,
    orderItemId: string,
    input: UpdateOrderItemInput,
  ): Promise<OrderDetail> {
    const eventsToEmit: OrderRealtimeEvent[] = [];

    await this.databaseService.db.transaction(async (tx) => {
      const order = await this.requireOrderForUpdate(tx, actor, orderId);
      if (order.status === 'completed' || order.status === 'cancelled') {
        throw new ConflictException(`Cannot update items on a ${order.status} order.`);
      }

      const [existing] = await tx
        .select()
        .from(schema.orderItems)
        .where(
          and(
            eq(schema.orderItems.id, orderItemId),
            eq(schema.orderItems.orderId, orderId),
            eq(schema.orderItems.organizationId, actor.organizationId),
            eq(schema.orderItems.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (!existing) throw new NotFoundException('Order item not found.');
      if (existing.isSentToKitchen) {
        throw new ConflictException(
          'Cannot modify an item that has already been sent to the kitchen.',
        );
      }

      const nextQty = input.quantity ?? existing.quantity;
      const totals = computeLineTotals(
        existing.unitPriceMinor,
        existing.modifiersTotalMinor,
        nextQty,
        existing.taxRateBpsSnapshot,
      );

      await tx
        .update(schema.orderItems)
        .set({
          quantity: nextQty,
          ...(input.specialInstructions !== undefined
            ? { specialInstructions: input.specialInstructions }
            : {}),
          ...totals,
          updatedAt: new Date(),
        })
        .where(eq(schema.orderItems.id, orderItemId));

      await this.recalculateOrderTotals(tx, orderId);
      await this.recordOrderEvent(tx, actor, orderId, null, 'order.item_updated', {
        orderItemId,
        updatedFields: Object.keys(input),
      });

      eventsToEmit.push({
        type: 'order.item_updated',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        payload: { orderItemId },
        occurredAt: new Date().toISOString(),
      });
    });

    this.emit(eventsToEmit);
    return this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
  }

  async removeOrderItem(
    actor: OutletActorContext,
    orderId: string,
    orderItemId: string,
  ): Promise<OrderDetail> {
    const eventsToEmit: OrderRealtimeEvent[] = [];

    await this.databaseService.db.transaction(async (tx) => {
      const order = await this.requireOrderForUpdate(tx, actor, orderId);
      if (order.status === 'completed' || order.status === 'cancelled') {
        throw new ConflictException(`Cannot remove items from a ${order.status} order.`);
      }

      const [existing] = await tx
        .select({
          id: schema.orderItems.id,
          isSentToKitchen: schema.orderItems.isSentToKitchen,
        })
        .from(schema.orderItems)
        .where(
          and(
            eq(schema.orderItems.id, orderItemId),
            eq(schema.orderItems.orderId, orderId),
            eq(schema.orderItems.organizationId, actor.organizationId),
            eq(schema.orderItems.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (!existing) throw new NotFoundException('Order item not found.');
      if (existing.isSentToKitchen) {
        throw new ConflictException(
          'Cannot remove an item that has already been sent to the kitchen.',
        );
      }

      await tx.delete(schema.orderItems).where(eq(schema.orderItems.id, orderItemId));
      await this.recalculateOrderTotals(tx, orderId);
      await this.recordOrderEvent(tx, actor, orderId, null, 'order.item_removed', {
        orderItemId,
      });

      eventsToEmit.push({
        type: 'order.item_removed',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        payload: { orderItemId },
        occurredAt: new Date().toISOString(),
      });
    });

    this.emit(eventsToEmit);
    return this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
  }

  async updateOrderStatus(
    actor: OutletActorContext,
    orderId: string,
    input: UpdateOrderStatusInput,
  ): Promise<OrderDetail> {
    const eventsToEmit: OrderRealtimeEvent[] = [];

    await this.databaseService.db.transaction(async (tx) => {
      const order = await this.requireOrderForUpdate(tx, actor, orderId);

      if (input.expectedVersion !== undefined && order.version !== input.expectedVersion) {
        throw new ConflictException(
          `Order version mismatch (expected ${input.expectedVersion}, actual ${order.version}).`,
        );
      }

      if (order.status === input.status) {
        throw new ConflictException(`Order is already in "${input.status}" status.`);
      }

      const allowed = ALLOWED_ORDER_TRANSITIONS[order.status];
      if (!allowed.includes(input.status)) {
        throw new BadRequestException(
          `Invalid order transition from "${order.status}" to "${input.status}".`,
        );
      }

      const now = new Date();
      await tx
        .update(schema.orders)
        .set({
          status: input.status,
          ...(input.status === 'placed' ? { placedAt: now } : {}),
          ...(input.status === 'served' ? { servedAt: now } : {}),
          ...(input.status === 'completed' ? { completedAt: now } : {}),
          ...(input.status === 'cancelled'
            ? { cancelledAt: now, cancelledReason: input.cancelledReason ?? null }
            : {}),
          version: order.version + 1,
          updatedAt: now,
        })
        .where(eq(schema.orders.id, orderId));

      // Coordinate table occupancy inside the same transaction.
      if (order.orderType === 'dine_in' && order.tableId) {
        if (input.status === 'placed') {
          await tx
            .update(schema.diningTables)
            .set({ status: 'occupied', updatedAt: now })
            .where(
              and(
                eq(schema.diningTables.id, order.tableId),
                eq(schema.diningTables.organizationId, actor.organizationId),
                eq(schema.diningTables.outletId, actor.outletId),
              ),
            );
        } else if (input.status === 'completed' || input.status === 'cancelled') {
          const [otherActive] = await tx
            .select({ id: schema.orders.id })
            .from(schema.orders)
            .where(
              and(
                eq(schema.orders.tableId, order.tableId),
                eq(schema.orders.organizationId, actor.organizationId),
                eq(schema.orders.outletId, actor.outletId),
                inArray(schema.orders.status, ACTIVE_TABLE_STATUSES),
              ),
            )
            .limit(1);

          if (!otherActive) {
            await tx
              .update(schema.diningTables)
              .set({ status: 'available', updatedAt: now })
              .where(
                and(
                  eq(schema.diningTables.id, order.tableId),
                  eq(schema.diningTables.organizationId, actor.organizationId),
                  eq(schema.diningTables.outletId, actor.outletId),
                ),
              );
          }
        }
      }

      await this.recordOrderEvent(tx, actor, orderId, null, 'order.status_updated', {
        previousStatus: order.status,
        newStatus: input.status,
        ...(input.cancelledReason ? { cancelledReason: input.cancelledReason } : {}),
      });

      eventsToEmit.push({
        type: 'order.status_updated',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        payload: { previousStatus: order.status, newStatus: input.status },
        occurredAt: now.toISOString(),
      });
    });

    this.emit(eventsToEmit);
    return this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
  }

  async generateKot(
    actor: OutletActorContext,
    orderId: string,
    input: GenerateKotInput,
  ): Promise<KotSummary> {
    if (input.idempotencyKey) {
      const [existing] = await this.databaseService.db
        .select({ id: schema.kitchenOrderTickets.id })
        .from(schema.kitchenOrderTickets)
        .where(
          and(
            eq(schema.kitchenOrderTickets.orderId, orderId),
            eq(schema.kitchenOrderTickets.organizationId, actor.organizationId),
            eq(schema.kitchenOrderTickets.outletId, actor.outletId),
            eq(schema.kitchenOrderTickets.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (existing) {
        const detail = await this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
        const found = detail.kots.find((k) => k.id === existing.id);
        if (found) return found;
      }
    }

    let createdKotId: string;
    let ticketNumber = 0;
    let label: string | null = null;

    await this.databaseService.db.transaction(async (tx) => {
      const order = await this.requireOrderForUpdate(tx, actor, orderId);
      if (order.status === 'completed' || order.status === 'cancelled') {
        throw new ConflictException(`Cannot generate a KOT for a ${order.status} order.`);
      }

      const kot = await this.createKotInternal(tx, actor, orderId, input);
      createdKotId = kot.id;
      ticketNumber = kot.ticketNumber;
      label = kot.label;
    });

    this.emit([
      {
        type: 'kot.created',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        kotId: createdKotId!,
        payload: { ticketNumber, label },
        occurredAt: new Date().toISOString(),
      },
    ]);

    const detail = await this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
    return detail.kots.find((k) => k.id === createdKotId!)!;
  }

  async updateKotItemStatus(
    actor: OutletActorContext,
    orderId: string,
    kotId: string,
    kotItemId: string,
    input: UpdateKotItemStatusInput,
  ): Promise<KotSummary> {
    let nextKotStatus: KotStatus = 'pending';

    await this.databaseService.db.transaction(async (tx) => {
      const [kotItem] = await tx
        .select()
        .from(schema.kotItems)
        .where(
          and(
            eq(schema.kotItems.id, kotItemId),
            eq(schema.kotItems.kotId, kotId),
            eq(schema.kotItems.organizationId, actor.organizationId),
            eq(schema.kotItems.outletId, actor.outletId),
          ),
        )
        .limit(1);

      if (!kotItem) throw new NotFoundException('KOT item not found.');

      const now = new Date();
      await tx
        .update(schema.kotItems)
        .set({
          status: input.status,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.status === 'preparing' ? { preparingAt: now } : {}),
          ...(input.status === 'ready' ? { readyAt: now } : {}),
          ...(input.status === 'served' ? { servedAt: now } : {}),
          ...(input.status === 'cancelled' ? { cancelledAt: now } : {}),
          updatedByEmployeeId: actor.employeeId,
          updatedAt: now,
        })
        .where(eq(schema.kotItems.id, kotItemId));

      const siblingItems = await tx
        .select({ status: schema.kotItems.status })
        .from(schema.kotItems)
        .where(eq(schema.kotItems.kotId, kotId));

      nextKotStatus = rollUpKotStatus(siblingItems.map((s) => s.status));

      await tx
        .update(schema.kitchenOrderTickets)
        .set({
          status: nextKotStatus,
          ...(nextKotStatus === 'preparing' ? { preparingAt: now } : {}),
          ...(nextKotStatus === 'ready' ? { readyAt: now } : {}),
          ...(nextKotStatus === 'served' ? { servedAt: now } : {}),
          ...(nextKotStatus === 'cancelled' ? { cancelledAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(schema.kitchenOrderTickets.id, kotId));

      await this.recordOrderEvent(tx, actor, orderId, kotId, 'kot_item.status_updated', {
        kotItemId,
        previousStatus: kotItem.status,
        newStatus: input.status,
        kotStatus: nextKotStatus,
      });
    });

    this.emit([
      {
        type: 'kot_item.status_updated',
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        kotId,
        payload: { kotItemId, status: input.status, kotStatus: nextKotStatus },
        occurredAt: new Date().toISOString(),
      },
    ]);

    const detail = await this.getOrderDetail(actor.organizationId, actor.outletId, orderId);
    const kot = detail.kots.find((k) => k.id === kotId);
    if (!kot) throw new NotFoundException('KOT not found.');
    return kot;
  }

  // ---- Internal transactional helpers ----

  private async requireOrderForUpdate(tx: DbTx, actor: OutletActorContext, orderId: string) {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.id, orderId),
          eq(schema.orders.organizationId, actor.organizationId),
          eq(schema.orders.outletId, actor.outletId),
        ),
      )
      .limit(1);

    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  private async insertOrderItemSnapshot(
    tx: DbTx,
    actor: OutletActorContext,
    orderId: string,
    input: OrderItemInput,
  ): Promise<string> {
    const [menuItem] = await tx
      .select()
      .from(schema.menuItems)
      .where(
        and(
          eq(schema.menuItems.id, input.menuItemId),
          eq(schema.menuItems.organizationId, actor.organizationId),
        ),
      )
      .limit(1);

    if (!menuItem) throw new NotFoundException('Menu item not found.');

    const [override] = await tx
      .select()
      .from(schema.menuItemOutletOverrides)
      .where(
        and(
          eq(schema.menuItemOutletOverrides.organizationId, actor.organizationId),
          eq(schema.menuItemOutletOverrides.outletId, actor.outletId),
          eq(schema.menuItemOutletOverrides.menuItemId, input.menuItemId),
        ),
      )
      .limit(1);

    const effectiveEnabled = override?.isEnabled ?? menuItem.isEnabled;
    const effectiveAvailable = override?.isAvailable ?? menuItem.isAvailable;
    const effectiveSoldOut = override?.isSoldOut ?? menuItem.isSoldOut;

    if (!effectiveEnabled || !effectiveAvailable || effectiveSoldOut) {
      throw new ConflictException(`Menu item "${menuItem.name}" is currently unavailable.`);
    }

    let unitPriceMinor = override?.priceMinor ?? menuItem.basePriceMinor;
    let variantNameSnapshot: string | null = null;

    if (input.variantId) {
      const [variant] = await tx
        .select()
        .from(schema.menuItemVariants)
        .where(
          and(
            eq(schema.menuItemVariants.id, input.variantId),
            eq(schema.menuItemVariants.menuItemId, input.menuItemId),
            eq(schema.menuItemVariants.organizationId, actor.organizationId),
          ),
        )
        .limit(1);

      if (!variant) throw new NotFoundException('Menu item variant not found.');
      if (!variant.isAvailable || variant.isSoldOut) {
        throw new ConflictException(`Variant "${variant.name}" is currently unavailable.`);
      }
      unitPriceMinor = variant.priceMinor;
      variantNameSnapshot = variant.name;
    }

    const uniqueModIds = [...new Set(input.modifierIds ?? [])];
    const resolvedModifiers: {
      modifierId: string;
      modifierGroupNameSnapshot: string;
      modifierNameSnapshot: string;
      priceMinorSnapshot: number;
    }[] = [];

    if (uniqueModIds.length > 0) {
      const modRows = await tx
        .select({
          id: schema.modifiers.id,
          name: schema.modifiers.name,
          priceMinor: schema.modifiers.priceMinor,
          isAvailable: schema.modifiers.isAvailable,
          isSoldOut: schema.modifiers.isSoldOut,
          groupName: schema.modifierGroups.name,
        })
        .from(schema.modifiers)
        .innerJoin(
          schema.modifierGroups,
          eq(schema.modifierGroups.id, schema.modifiers.modifierGroupId),
        )
        .where(
          and(
            eq(schema.modifiers.organizationId, actor.organizationId),
            inArray(schema.modifiers.id, uniqueModIds),
          ),
        );

      if (modRows.length !== uniqueModIds.length) {
        throw new NotFoundException('One or more modifiers were not found.');
      }

      for (const m of modRows) {
        if (!m.isAvailable || m.isSoldOut) {
          throw new ConflictException(`Modifier "${m.name}" is currently unavailable.`);
        }
        resolvedModifiers.push({
          modifierId: m.id,
          modifierGroupNameSnapshot: m.groupName,
          modifierNameSnapshot: m.name,
          priceMinorSnapshot: m.priceMinor,
        });
      }
    }

    const modifiersTotalMinor = resolvedModifiers.reduce((sum, m) => sum + m.priceMinorSnapshot, 0);
    const totals = computeLineTotals(
      unitPriceMinor,
      modifiersTotalMinor,
      input.quantity,
      menuItem.taxRateBps,
    );

    const [createdItem] = await tx
      .insert(schema.orderItems)
      .values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        menuItemId: menuItem.id,
        variantId: input.variantId ?? null,
        itemNameSnapshot: menuItem.name,
        variantNameSnapshot,
        unitPriceMinor,
        modifiersTotalMinor,
        taxRateBpsSnapshot: menuItem.taxRateBps,
        quantity: input.quantity,
        ...totals,
        specialInstructions: input.specialInstructions ?? null,
        isSentToKitchen: false,
        addedByEmployeeId: actor.employeeId,
      })
      .returning({ id: schema.orderItems.id });

    if (!createdItem) throw new Error('Failed to create order item.');

    if (resolvedModifiers.length > 0) {
      await tx.insert(schema.orderItemModifiers).values(
        resolvedModifiers.map((m) => ({
          organizationId: actor.organizationId,
          orderItemId: createdItem.id,
          ...m,
        })),
      );
    }

    return createdItem.id;
  }

  private async recalculateOrderTotals(tx: DbTx, orderId: string): Promise<void> {
    const [sums] = await tx
      .select({
        subtotal: sql<number>`coalesce(sum(${schema.orderItems.lineSubtotalMinor}), 0)::int`,
        tax: sql<number>`coalesce(sum(${schema.orderItems.lineTaxMinor}), 0)::int`,
        total: sql<number>`coalesce(sum(${schema.orderItems.lineTotalMinor}), 0)::int`,
      })
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, orderId));

    await tx
      .update(schema.orders)
      .set({
        subtotalMinor: sums?.subtotal ?? 0,
        taxMinor: sums?.tax ?? 0,
        totalMinor: sums?.total ?? 0,
        version: sql`${schema.orders.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.orders.id, orderId));
  }

  private async createKotInternal(
    tx: DbTx,
    actor: OutletActorContext,
    orderId: string,
    input: GenerateKotInput,
  ) {
    const unsentItems = await tx
      .select({
        id: schema.orderItems.id,
        quantity: schema.orderItems.quantity,
        specialInstructions: schema.orderItems.specialInstructions,
      })
      .from(schema.orderItems)
      .where(
        and(
          eq(schema.orderItems.orderId, orderId),
          eq(schema.orderItems.organizationId, actor.organizationId),
          eq(schema.orderItems.outletId, actor.outletId),
          eq(schema.orderItems.isSentToKitchen, false),
          ...(input.orderItemIds && input.orderItemIds.length > 0
            ? [inArray(schema.orderItems.id, input.orderItemIds)]
            : []),
        ),
      );

    if (
      input.orderItemIds &&
      input.orderItemIds.length > 0 &&
      unsentItems.length !== new Set(input.orderItemIds).size
    ) {
      throw new ConflictException(
        'One or more specified items do not exist or have already been sent to a KOT.',
      );
    }

    if (unsentItems.length === 0) {
      throw new ConflictException('No unsent items available for KOT generation.');
    }

    const [maxTicket] = await tx
      .select({
        maxNum: sql<number>`coalesce(max(${schema.kitchenOrderTickets.ticketNumber}), 0)::int`,
      })
      .from(schema.kitchenOrderTickets)
      .where(eq(schema.kitchenOrderTickets.orderId, orderId));

    const ticketNumber = (maxTicket?.maxNum ?? 0) + 1;
    const defaultLabel = ticketNumber === 1 ? 'New Order' : `Addition #${ticketNumber}`;

    const [kot] = await tx
      .insert(schema.kitchenOrderTickets)
      .values({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        orderId,
        ticketNumber,
        label: input.label ?? defaultLabel,
        status: 'pending',
        idempotencyKey: input.idempotencyKey ?? null,
        createdByEmployeeId: actor.employeeId,
      })
      .returning({
        id: schema.kitchenOrderTickets.id,
        ticketNumber: schema.kitchenOrderTickets.ticketNumber,
        label: schema.kitchenOrderTickets.label,
      });

    if (!kot) throw new Error('Failed to create KOT.');

    await tx.insert(schema.kotItems).values(
      unsentItems.map((item) => ({
        organizationId: actor.organizationId,
        outletId: actor.outletId,
        kotId: kot.id,
        orderItemId: item.id,
        quantity: item.quantity,
        status: 'pending' as const,
        notes: item.specialInstructions,
      })),
    );

    await tx
      .update(schema.orderItems)
      .set({ isSentToKitchen: true, updatedAt: new Date() })
      .where(
        inArray(
          schema.orderItems.id,
          unsentItems.map((i) => i.id),
        ),
      );

    await this.recordOrderEvent(tx, actor, orderId, kot.id, 'kot.created', {
      ticketNumber: kot.ticketNumber,
      label: kot.label,
      itemCount: unsentItems.length,
    });

    return kot;
  }

  private async recordOrderEvent(
    tx: DbTx,
    actor: OutletActorContext,
    orderId: string,
    kotId: string | null,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await tx.insert(schema.orderEvents).values({
      organizationId: actor.organizationId,
      outletId: actor.outletId,
      orderId,
      kotId,
      eventType,
      actorEmployeeId: actor.employeeId,
      actorUserId: actor.userId,
      payload,
    });

    await tx.insert(schema.auditLogs).values({
      organizationId: actor.organizationId,
      outletId: actor.outletId,
      actorUserId: actor.userId,
      actorEmployeeId: actor.employeeId,
      action: eventType,
      entityType: kotId ? 'kot' : 'order',
      entityId: kotId ?? orderId,
      metadata: payload,
    });
  }
}
