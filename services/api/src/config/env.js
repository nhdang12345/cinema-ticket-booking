import { z } from 'zod';
import { parseServicePrivateKey } from '../service-token.js';

const booleanString = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return val;
}, z.boolean());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().optional(),
    API_PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().url().optional(),
    POSTGRES_USER: z.string().min(1).optional(),
    POSTGRES_PASSWORD: z.string().min(1).optional(),
    POSTGRES_HOST: z.string().min(1).default('localhost'),
    POSTGRES_PORT: z.coerce.number().int().positive().default(5432),
    POSTGRES_DB: z.string().min(1).default('cinema_core'),

    JWT_ACCESS_SECRET: z
      .string({ required_error: 'JWT_ACCESS_SECRET là bắt buộc' })
      .refine((val) => Buffer.byteLength(val, 'utf8') >= 32, {
        message: 'JWT_ACCESS_SECRET phải có độ dài tối thiểu 32 byte',
      }),
    JWT_ISSUER: z.string().min(1, 'JWT_ISSUER là bắt buộc'),
    JWT_AUDIENCE: z.string().min(1, 'JWT_AUDIENCE là bắt buộc'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),

    REFRESH_COOKIE_PATH: z.string().min(1).default('/api/auth'),
    COOKIE_SECURE: booleanString.optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(10),
    REQUIRE_EMAIL_VERIFICATION: booleanString.default(false),

    CORS_ORIGINS: z
      .string({ required_error: 'CORS_ORIGINS là bắt buộc' })
      .min(1, 'CORS_ORIGINS không được để trống')
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .refine((origins) => origins.length > 0, {
        message: 'CORS_ORIGINS phải có ít nhất một origin hợp lệ',
      })
      .refine((origins) => !origins.includes('*'), {
        message: 'CORS_ORIGINS không được phép chứa "*"',
      })
      .refine(
        (origins) =>
          origins.every((o) => {
            try {
              const url = new URL(o);
              return url.protocol === 'http:' || url.protocol === 'https:';
            } catch {
              return false;
            }
          }),
        { message: 'Mỗi phần tử trong CORS_ORIGINS phải là URL http/https hợp lệ' },
      ),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),
    AUTH_LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(24),
    NOTIFICATION_SERVICE_URL: z.url({ protocol: /^https?$/ }).optional(),
    NOTIFICATION_API_KEY: z.preprocess(
      (value) => value === '' ? undefined : value,
      z.string().min(32).optional(),
    ),
    PAYMENT_SERVICE_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:4001'),
    PAYMENT_API_KEY: z.preprocess(
      (value) => value === '' ? undefined : value,
      z.string().min(32).optional(),
    ),
    SERVICE_AUTH_PRIVATE_KEY: z.preprocess(
      (value) => value === '' ? undefined : value,
      z.string().transform((value, ctx) => {
        try {
          return parseServicePrivateKey(value);
        } catch (error) {
          ctx.addIssue({ code: 'custom', message: error.message });
          return z.NEVER;
        }
      }).optional(),
    ),
    PAYMENT_WEBHOOK_SECRET: z.preprocess(
      (value) => value === '' ? undefined : value,
      z.string().min(16).optional(),
    ),
    WEB_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
    AUTH_RESEND_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    AUTH_RESEND_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
    SEAT_HOLD_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    SEAT_HOLD_MAX_ACTIVE_PER_USER: z.coerce.number().int().positive().default(3),
    SEAT_HOLD_MAX_ACTIVE_PER_IP: z.coerce.number().int().positive().default(5),
    SEAT_HOLD_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    SEAT_HOLD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
    BOOKING_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    BOOKING_LOOKUP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
    BOOKING_CHECK_IN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      for (const name of ['WEB_BASE_URL', 'NOTIFICATION_SERVICE_URL']) {
        if (!data[name]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [name],
            message: 'Bắt buộc khai báo trong production',
          });
        }
      }
    }

    if (!data.DATABASE_URL && (!data.POSTGRES_USER || !data.POSTGRES_PASSWORD)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'Cần cung cấp DATABASE_URL hoặc đầy đủ POSTGRES_USER và POSTGRES_PASSWORD',
      });
    }
  });

/**
 * Kiểm chứng biến môi trường mà không làm lộ giá trị bí mật trong thông báo lỗi.
 * @param {Record<string, unknown>} [rawEnv]
 */
export function parseEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const fieldErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'env';
      if (!fieldErrors[key]) fieldErrors[key] = [];
      fieldErrors[key].push(issue.message);
    }
    const err = new Error(
      `Cấu hình biến môi trường không hợp lệ: ${Object.entries(fieldErrors)
        .map(([k, msgs]) => `${k} (${msgs.join('; ')})`)
        .join(', ')}`,
    );
    err.fieldErrors = fieldErrors;
    throw err;
  }

  const data = parsed.data;
  const port = data.PORT ?? data.API_PORT;
  const databaseUrl =
    data.DATABASE_URL ??
    `postgres://${encodeURIComponent(data.POSTGRES_USER)}:${encodeURIComponent(data.POSTGRES_PASSWORD)}@${data.POSTGRES_HOST}:${data.POSTGRES_PORT}/${data.POSTGRES_DB}`;
  const cookieSecure = data.COOKIE_SECURE ?? data.NODE_ENV === 'production';

  return {
    ...data,
    PORT: port,
    API_PORT: port,
    DATABASE_URL: databaseUrl,
    COOKIE_SECURE: cookieSecure,
    NOTIFICATION_SERVICE_URL: data.NOTIFICATION_SERVICE_URL ?? 'http://localhost:4002',
    WEB_BASE_URL: data.WEB_BASE_URL ?? 'http://localhost:5173',
  };
}

/**
 * Nạp và kiểm chứng biến môi trường khi khởi động service; dừng process nếu không hợp lệ.
 * @param {Record<string, unknown>} [rawEnv]
 */
export function loadEnv(rawEnv = process.env) {
  try {
    return parseEnv(rawEnv);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
