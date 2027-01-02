import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getDatabaseConfig, type DatabaseConfig } from './config';
import * as schema from './schema';

export type DatabaseSchema = typeof schema;
export type DrizzleDatabase = NodePgDatabase<DatabaseSchema>;

export interface HealthCheckResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export interface DatabaseClient {
  readonly db: DrizzleDatabase;
  readonly pool: Pool;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  healthCheck(): Promise<HealthCheckResult>;
}

export function createDatabasePool(config: DatabaseConfig): Pool {
  return new Pool({
    connectionString: config.url,
    max: config.poolSize,
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    idleTimeoutMillis: config.idleTimeoutMs,
  });
}

export function createDatabaseClient(config: DatabaseConfig = getDatabaseConfig()): DatabaseClient {
  const pool = createDatabasePool(config);
  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    async connect(): Promise<void> {
      const client = await pool.connect();
      client.release();
    },
    async disconnect(): Promise<void> {
      await pool.end();
    },
    async healthCheck(): Promise<HealthCheckResult> {
      const startedAt = Date.now();
      try {
        await db.execute(sql`SELECT 1`);
        return {
          ok: true,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - startedAt,
          error: err instanceof Error ? err.message : 'Database health check failed.',
        };
      }
    },
  };
}
