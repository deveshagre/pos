import { Module } from '@nestjs/common';
import { MenuController } from './menu.controller';
import { DrizzleMenuRepository } from './menu.repository';
import { MenuService } from './menu.service';

@Module({
  controllers: [MenuController],
  providers: [DrizzleMenuRepository, MenuService],
  exports: [MenuService],
})
export class MenuModule {}
