import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  TEMPORAL_ADDRESS: z.string().default('localhost:7233'),
  TEMPORAL_NAMESPACE: z.string().default('default'),
  TEMPORAL_TASK_QUEUE: z.string().default('hotel-rate-comparator'),
  SUPPLIER_A_URL: z.string().url().default('http://localhost:3001/supplierA/hotels'),
  SUPPLIER_B_URL: z.string().url().default('http://localhost:3001/supplierB/hotels'),
  SUPPLIER_RESPONSE_DEADLINE_MS: z.coerce.number().int().min(100).default(5000),
  ACTIVITY_START_TO_CLOSE_TIMEOUT: z.string().default('15s'),
  ACTIVITY_SCHEDULE_TO_CLOSE_TIMEOUT: z.string().default('25s'),
  ACTIVITY_HEARTBEAT_TIMEOUT: z.string().default('1500ms'),
  ACTIVITY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}

export const config: AppConfig = loadConfig();
