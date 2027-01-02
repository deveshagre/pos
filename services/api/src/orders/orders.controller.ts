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
import { OrdersService } from './orders.service';

@Controller('organizations/:organizationId/outlets/:outletId')
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly ordersService: OrdersService) {}

  @Get('orders')
  @RequireOutletAccess()
  listOrders(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.ordersService.listOrders(ctx, query);
  }

  @Post('orders')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  createOrder(@CurrentAuthContext() ctx: AuthorizationContext, @Body() body: unknown) {
    return this.ordersService.createOrder(ctx, body);
  }

  @Get('orders/:orderId')
  @RequireOutletAccess()
  getOrderDetail(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
  ) {
    return this.ordersService.getOrderDetail(ctx, orderId);
  }

  @Post('orders/:orderId/items')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  addOrderItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
  ) {
    return this.ordersService.addOrderItem(ctx, orderId, body);
  }

  @Patch('orders/:orderId/items/:itemId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  updateOrderItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.ordersService.updateOrderItem(ctx, orderId, itemId, body);
  }

  @Delete('orders/:orderId/items/:itemId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  removeOrderItem(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Param('itemId') itemId: string,
  ) {
    return this.ordersService.removeOrderItem(ctx, orderId, itemId);
  }

  @Patch('orders/:orderId/status')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  updateOrderStatus(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
  ) {
    return this.ordersService.updateOrderStatus(ctx, orderId, body);
  }

  @Post('orders/:orderId/kots')
  @HttpCode(HttpStatus.CREATED)
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  generateKot(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
  ) {
    return this.ordersService.generateKot(ctx, orderId, body);
  }

  @Get('kots')
  @RequireOutletAccess()
  listOutletKots(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Query('status') status?: string,
  ) {
    return this.ordersService.listOutletKots(ctx, status);
  }

  @Patch('orders/:orderId/kots/:kotId/items/:kotItemId/status')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.KOT_UPDATE)
  updateKotItemStatus(
    @CurrentAuthContext() ctx: AuthorizationContext,
    @Param('orderId') orderId: string,
    @Param('kotId') kotId: string,
    @Param('kotItemId') kotItemId: string,
    @Body() body: unknown,
  ) {
    return this.ordersService.updateKotItemStatus(ctx, orderId, kotId, kotItemId, body);
  }
}
