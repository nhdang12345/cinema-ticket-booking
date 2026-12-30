import { z } from 'zod';
import { servicePublicKey } from './service-auth.js';

const httpUrl = z.url({ protocol: /^https?$/ });
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4001),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  PAYMENT_API_KEY: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().min(32).optional(),
  ),
  SERVICE_AUTH_PUBLIC_KEY: servicePublicKey,
  PAYMENT_PUBLIC_URL: httpUrl.default('http://localhost:4001'),
  PAYMENT_RETURN_URL: httpUrl.default('http://localhost:5173/booking/payment-result'),
  PAYMENT_WEBHOOK_SECRET: z.string().min(16),
  CORE_WEBHOOK_URL: httpUrl.default('http://localhost:4000/api/payments/webhook'),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse({
    ...env,
    PORT: env.PORT ?? env.PAYMENT_PORT,
    DATABASE_URL: env.DATABASE_URL_PAYMENT ?? env.DATABASE_URL,
    PAYMENT_PUBLIC_URL: env.PAYMENT_PUBLIC_URL ?? env.RENDER_EXTERNAL_URL,
  });
  if (!parsed.success) {
    console.error('Biến môi trường không hợp lệ:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
