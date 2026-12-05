import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .default('postgresql://supplysphere:supplysphere_dev_pass@localhost:5432/supplysphere?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_min_32_characters_long'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_min_32_characters_long'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  COOKIE_SECURE: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  PLANNING_SERVICE_URL: z.string().default('http://localhost:8000'),
  INTERNAL_SERVICE_SECRET: z.string().default('dev_internal_service_key_change_me'),
  WEBHOOK_SIGNING_SECRET: z.string().default('dev_webhook_secret'),
  DATA_STORE_MODE: z
    .enum(['prisma', 'memory'])
    .default(process.env.NODE_ENV === 'test' ? 'memory' : 'prisma'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
