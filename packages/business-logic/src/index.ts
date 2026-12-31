import type { OrderLineItem } from '@pos/types';

export interface OrderTotals {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export function calculateLineSubtotalMinor(item: OrderLineItem): number {
  return item.unitPriceMinor * item.quantity;
}

export function calculateOrderTotals(items: readonly OrderLineItem[]): OrderTotals {
  let subtotalMinor = 0;
  let discountMinor = 0;
  let taxMinor = 0;

  for (const item of items) {
    const lineSubtotal = calculateLineSubtotalMinor(item);
    const lineDiscount = Math.min(item.discountMinor ?? 0, lineSubtotal);
    const taxable = lineSubtotal - lineDiscount;
    const lineTax = Math.round((taxable * item.taxRateBps) / 10_000);

    subtotalMinor += lineSubtotal;
    discountMinor += lineDiscount;
    taxMinor += lineTax;
  }

  return {
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor: subtotalMinor - discountMinor + taxMinor,
  };
}
