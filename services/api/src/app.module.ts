import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { AuthorizationModule } from './authorization/authorization.module';
import { DatabaseModule } from './database/database.module';
import { MenuModule } from './menu/menu.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { OrdersModule } from './orders/orders.module';
import { TablesModule } from './tables/tables.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AuthorizationModule,
    OnboardingModule,
    AdminModule,
    MenuModule,
    TablesModule,
    OrdersModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
