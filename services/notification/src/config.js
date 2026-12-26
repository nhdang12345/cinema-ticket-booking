import { z } from 'zod';
import { servicePublicKey } from './service-auth.js';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4002),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  NOTIFICATION_API_KEY: z.string().min(32),
  SERVICE_AUTH_PUBLIC_KEY: servicePublicKey,
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  MAIL_FROM: z.string().min(1),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse({
    ...env,
    PORT: env.PORT ?? env.NOTIFICATION_PORT,
    DATABASE_URL: env.DATABASE_URL_NOTIFICATION ?? env.DATABASE_URL,
  });
  if (!parsed.success) {
    console.error('Biến môi trường không hợp lệ:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
