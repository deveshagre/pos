import { Module } from '@nestjs/common';
import { ORDER_EVENT_PUBLISHER, OrderEventsService } from './order-events.service';
import { OrdersController } from './orders.controller';
import { DrizzleOrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

@Module({
  controllers: [OrdersController],
  providers: [
    OrderEventsService,
    {
      provide: ORDER_EVENT_PUBLISHER,
      useExisting: OrderEventsService,
    },
    DrizzleOrdersRepository,
    OrdersService,
  ],
  exports: [OrdersService, OrderEventsService],
})
export class OrdersModule {}
