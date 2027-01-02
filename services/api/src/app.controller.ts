import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { type HealthCheckResult } from '@pos/database';
import { Public } from './auth/decorators/public.decorator';
import { DatabaseService } from './database/database.service';

@Controller()
export class AppController {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  @Public()
  @Get('health')
  getHealth(): { status: string; service: string } {
    return { status: 'ok', service: 'pos-api' };
  }

  @Public()
  @Get('health/db')
  async getDatabaseHealth(): Promise<{
    status: string;
    service: string;
    database: HealthCheckResult;
  }> {
    const database = await this.databaseService.checkHealth();
    if (!database.ok) {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'pos-api',
        database,
      });
    }

    return {
      status: 'ok',
      service: 'pos-api',
      database,
    };
  }
}
