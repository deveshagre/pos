import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { DrizzleAdminRepository } from './admin.repository';
import { ADMIN_DATA_SOURCE, AdminService } from './admin.service';

@Module({
  controllers: [AdminController],
  providers: [
    DrizzleAdminRepository,
    {
      provide: ADMIN_DATA_SOURCE,
      useExisting: DrizzleAdminRepository,
    },
    AdminService,
  ],
  exports: [AdminService],
})
export class AdminModule {}
