import { Module } from '@nestjs/common'
import { ShopItemsController } from './shop-items.controller'
import { ShopItemsService } from './shop-items.service'
import { OrdersController } from './orders.controller'
import { OrdersService } from './orders.service'

@Module({
  controllers: [ShopItemsController, OrdersController],
  providers: [ShopItemsService, OrdersService],
  exports: [ShopItemsService, OrdersService],
})
export class ShopModule {}
