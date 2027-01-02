import { Injectable } from '@nestjs/common';
import { Subject, type Observable } from 'rxjs';
import type { OrderEventPublisher, OrderRealtimeEvent } from './orders.types';

export const ORDER_EVENT_PUBLISHER = Symbol('ORDER_EVENT_PUBLISHER');

/**
 * In-process real-time event bus for order & KOT updates.
 * Future KDS/waiter WebSocket gateways (or SQS/EventBridge adapters) can subscribe
 * to `events$` or swap the `ORDER_EVENT_PUBLISHER` provider without changing order logic.
 */
@Injectable()
export class OrderEventsService implements OrderEventPublisher {
  private readonly subject = new Subject<OrderRealtimeEvent>();

  readonly events$: Observable<OrderRealtimeEvent> = this.subject.asObservable();

  publish(event: OrderRealtimeEvent): void {
    this.subject.next(event);
  }
}
