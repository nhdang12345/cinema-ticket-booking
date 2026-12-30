import { z } from 'zod';
import { servicePublicKey } from './service-auth.js';

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** 'Cinema <a@b.com>' hoặc 'a@b.com' -> { name, email }. Không hợp lệ thì trả null. */
export function parseSender(value) {
  const named = /^\s*"?([^"<>]*?)"?\s*<([^<>]+)>\s*$/.exec(value);
  const email = (named?.[2] ?? value).trim();
  if (!EMAIL.test(email)) return null;
  return { ...(named?.[1] && { name: named[1] }), email };
}

// Để trống trên trang cấu hình cũng coi như chưa đặt.
const optional = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4002),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  NOTIFICATION_API_KEY: z.string().min(32),
  SERVICE_AUTH_PUBLIC_KEY: servicePublicKey,
  BREVO_API_KEY: optional(z.string().trim().min(20)),
  SMTP_HOST: optional(z.string().min(1)),
  SMTP_PORT: optional(z.coerce.number().int().positive()),
  MAIL_FROM: z.string().min(1).refine((value) => parseSender(value), 'Phải có dạng: Cinema <email@example.com>'),
}).superRefine((config, context) => {
  // Có BREVO_API_KEY thì gửi qua Brevo, không thì phải có SMTP.
  if (config.BREVO_API_KEY) return;
  for (const name of ['SMTP_HOST', 'SMTP_PORT']) {
    if (!config[name]) context.addIssue({ code: 'custom', path: [name], message: 'Cần khi không có BREVO_API_KEY' });
  }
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
