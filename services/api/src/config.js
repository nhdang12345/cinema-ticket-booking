import { z } from 'zod';

// Kiểm tra biến môi trường khi khởi động: thiếu hoặc sai thì dừng ngay.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),
  CORS_ORIGINS: z.string().transform((s) => s.split(',').map((o) => o.trim())),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    console.error('Biến môi trường không hợp lệ:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
