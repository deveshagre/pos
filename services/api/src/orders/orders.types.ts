export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderStatus =
  'draft' | 'placed' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled';
export type KotStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type KotItemStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface OrderItemModifierSnapshot {
  id: string;
  modifierId: string | null;
  modifierGroupNameSnapshot: string;
  modifierNameSnapshot: string;
  priceMinorSnapshot: number;
}

export interface OrderItemSummary {
  id: string;
  orderId: string;
  menuItemId: string | null;
  variantId: string | null;
  itemNameSnapshot: string;
  variantNameSnapshot: string | null;
  unitPriceMinor: number;
  modifiersTotalMinor: number;
  taxRateBpsSnapshot: number;
  quantity: number;
  lineSubtotalMinor: number;
  lineTaxMinor: number;
  lineTotalMinor: number;
  specialInstructions: string | null;
  isSentToKitchen: boolean;
  addedByEmployeeId: string;
  createdAt: string;
  modifiers: OrderItemModifierSnapshot[];
}

export interface KotItemSummary {
  id: string;
  kotId: string;
  orderItemId: string;
  quantity: number;
  status: KotItemStatus;
  notes: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  updatedByEmployeeId: string | null;
  itemNameSnapshot?: string;
  variantNameSnapshot?: string | null;
  specialInstructions?: string | null;
}

export interface KotSummary {
  id: string;
  organizationId: string;
  outletId: string;
  orderId: string;
  ticketNumber: number;
  label: string | null;
  status: KotStatus;
  createdByEmployeeId: string;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: KotItemSummary[];
}

export interface OrderEventSummary {
  id: string;
  orderId: string;
  kotId: string | null;
  eventType: string;
  actorEmployeeId: string | null;
  actorUserId: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrderSummary {
  id: string;
  organizationId: string;
  outletId: string;
  tableId: string | null;
  orderNumber: string;
  orderType: OrderType;
  status: OrderStatus;
  currency: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  guestCount: number | null;
  notes: string | null;
  createdByEmployeeId: string;
  placedAt: string | null;
  servedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelledReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderSummary {
  items: OrderItemSummary[];
  kots: KotSummary[];
  events: OrderEventSummary[];
}

export interface OutletActorContext {
  organizationId: string;
  outletId: string;
  userId: string;
  employeeId: string;
}

export interface OrderRealtimeEvent {
  type:
    | 'order.created'
    | 'order.item_added'
    | 'order.item_updated'
    | 'order.item_removed'
    | 'order.status_updated'
    | 'kot.created'
    | 'kot_item.status_updated';
  organizationId: string;
  outletId: string;
  orderId: string;
  kotId?: string;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export interface OrderEventPublisher {
  publish(event: OrderRealtimeEvent): void;
}
