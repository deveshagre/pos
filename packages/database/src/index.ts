export interface DatabaseConfig {
  url: string;
  poolSize?: number;
}

export interface HealthCheckResult {
  ok: boolean;
  latencyMs?: number;
}

export interface DatabaseClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  healthCheck(): Promise<HealthCheckResult>;
}
