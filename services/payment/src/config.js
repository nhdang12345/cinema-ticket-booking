import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4001),
  DATABASE_URL: z.string().url(),
  PAYMENT_WEBHOOK_SECRET: z.string().min(16),
  CORE_WEBHOOK_URL: z.string().url(),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    console.error('Biến môi trường không hợp lệ:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
