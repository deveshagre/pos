export interface DatabaseConfig {
  url: string;
  poolSize: number;
  ssl: boolean;
  connectionTimeoutMs: number;
  idleTimeoutMs: number;
}

const DEFAULT_POOL_SIZE = 10;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5000;
const DEFAULT_IDLE_TIMEOUT_MS = 30000;

function parsePositiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid environment variable ${name}: expected a positive integer.`);
  }

  return parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  throw new Error(`Invalid boolean environment variable value: "${value}".`);
}

export function getDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const url = env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('Missing required environment variable: DATABASE_URL.');
  }

  return {
    url,
    poolSize: parsePositiveInt(env.DATABASE_POOL_MAX, DEFAULT_POOL_SIZE, 'DATABASE_POOL_MAX'),
    ssl: parseBoolean(env.DATABASE_SSL, false),
    connectionTimeoutMs: parsePositiveInt(
      env.DATABASE_CONNECTION_TIMEOUT_MS,
      DEFAULT_CONNECTION_TIMEOUT_MS,
      'DATABASE_CONNECTION_TIMEOUT_MS',
    ),
    idleTimeoutMs: parsePositiveInt(
      env.DATABASE_IDLE_TIMEOUT_MS,
      DEFAULT_IDLE_TIMEOUT_MS,
      'DATABASE_IDLE_TIMEOUT_MS',
    ),
  };
}
