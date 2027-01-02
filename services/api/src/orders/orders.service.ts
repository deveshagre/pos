import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  createOrderSchema,
  generateKotSchema,
  kotItemStatusSchema,
  listOrdersQuerySchema,
  orderItemInputSchema,
  updateKotItemStatusSchema,
  updateOrderItemSchema,
  updateOrderStatusSchema,
} from '@pos/validation';
import { isUuid } from '../authorization/authorization.service';
import type { AuthorizationContext } from '../authorization/authorization.types';
import { DrizzleOrdersRepository } from './orders.repository';
import type { KotStatus, OutletActorContext } from './orders.types';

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
export class OrdersService {
  constructor(@Inject(DrizzleOrdersRepository) private readonly repo: DrizzleOrdersRepository) {}

  listOrders(ctx: AuthorizationContext, rawQuery: unknown) {
    const query = parseOrThrow(listOrdersQuerySchema.safeParse(rawQuery));
    const actor = toOutletActor(ctx);
    return this.repo.listOrders(actor.organizationId, actor.outletId, query);
  }

  getOrderDetail(ctx: AuthorizationContext, orderId: string) {
    assertUuid(orderId, 'Order');
    const actor = toOutletActor(ctx);
    return this.repo.getOrderDetail(actor.organizationId, actor.outletId, orderId);
  }

  listOutletKots(ctx: AuthorizationContext, rawStatus?: string) {
    let status: KotStatus | undefined;
    if (rawStatus !== undefined && rawStatus.trim() !== '') {
      status = parseOrThrow(kotItemStatusSchema.safeParse(rawStatus));
    }
    const actor = toOutletActor(ctx);
    return this.repo.listOutletKots(actor.organizationId, actor.outletId, status);
  }

  createOrder(ctx: AuthorizationContext, body: unknown) {
    const input = parseOrThrow(createOrderSchema.safeParse(body));
    return this.repo.createOrder(toOutletActor(ctx), input);
  }

  addOrderItem(ctx: AuthorizationContext, orderId: string, body: unknown) {
    assertUuid(orderId, 'Order');
    const input = parseOrThrow(orderItemInputSchema.safeParse(body));
    return this.repo.addOrderItem(toOutletActor(ctx), orderId, input);
  }

  updateOrderItem(ctx: AuthorizationContext, orderId: string, itemId: string, body: unknown) {
    assertUuid(orderId, 'Order');
    assertUuid(itemId, 'Order item');
    const input = parseOrThrow(updateOrderItemSchema.safeParse(body));
    return this.repo.updateOrderItem(toOutletActor(ctx), orderId, itemId, input);
  }

  removeOrderItem(ctx: AuthorizationContext, orderId: string, itemId: string) {
    assertUuid(orderId, 'Order');
    assertUuid(itemId, 'Order item');
    return this.repo.removeOrderItem(toOutletActor(ctx), orderId, itemId);
  }

  updateOrderStatus(ctx: AuthorizationContext, orderId: string, body: unknown) {
    assertUuid(orderId, 'Order');
    const input = parseOrThrow(updateOrderStatusSchema.safeParse(body));
    return this.repo.updateOrderStatus(toOutletActor(ctx), orderId, input);
  }

  generateKot(ctx: AuthorizationContext, orderId: string, body: unknown) {
    assertUuid(orderId, 'Order');
    const input = parseOrThrow(generateKotSchema.safeParse(body ?? {}));
    return this.repo.generateKot(toOutletActor(ctx), orderId, input);
  }

  updateKotItemStatus(
    ctx: AuthorizationContext,
    orderId: string,
    kotId: string,
    kotItemId: string,
    body: unknown,
  ) {
    assertUuid(orderId, 'Order');
    assertUuid(kotId, 'KOT');
    assertUuid(kotItemId, 'KOT item');
    const input = parseOrThrow(updateKotItemStatusSchema.safeParse(body));
    return this.repo.updateKotItemStatus(toOutletActor(ctx), orderId, kotId, kotItemId, input);
  }
}
