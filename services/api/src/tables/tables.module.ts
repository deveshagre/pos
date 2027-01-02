import { Module } from '@nestjs/common';
import { TablesController } from './tables.controller';
import { DrizzleTablesRepository } from './tables.repository';
import { TablesService } from './tables.service';

@Module({
  controllers: [TablesController],
  providers: [DrizzleTablesRepository, TablesService],
  exports: [TablesService],
})
export class TablesModule {}
