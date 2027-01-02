import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import {
  createDatabaseClient,
  getDatabaseConfig,
  type DatabaseClient,
  type DrizzleDatabase,
  type HealthCheckResult,
} from '@pos/database';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private client: DatabaseClient | null = null;

  getClient(): DatabaseClient {
    if (!this.client) {
      const config = getDatabaseConfig();
      this.client = createDatabaseClient(config);
    }
    return this.client;
  }

  get db(): DrizzleDatabase {
    return this.getClient().db;
  }

  async checkHealth(): Promise<HealthCheckResult> {
    try {
      return await this.getClient().healthCheck();
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Database configuration error.',
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.disconnect();
      this.client = null;
    }
  }
}
