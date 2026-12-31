export type EntityId = string;

export interface BaseEntity {
  id: EntityId;
  createdAt: string;
  updatedAt: string;
}

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY' | 'KIOSK';

export type OrderStatus =
  | 'OPEN'
  | 'KOT_SENT'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'BILLED'
  | 'PAID'
  | 'CANCELLED'
  | 'VOIDED';

export type TableStatus = 'VACANT' | 'OCCUPIED' | 'BILLED' | 'RESERVED';

export type PaymentMethod = 'CASH' | 'CARD' | 'UPI' | 'WALLET' | 'OTHER';

export type StaffRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'WAITER' | 'KITCHEN';

export interface Money {
  amountMinor: number;
  currency: string;
}

export interface OrderLineItem {
  menuItemId: EntityId;
  name: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number;
  discountMinor?: number;
}
