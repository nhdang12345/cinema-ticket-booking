import { z } from 'zod';

export const createPaymentRequest = z.strictObject({
  bookingId: z.uuid(),
  amount: z.number().int().min(1).max(2147483647),
  currency: z.literal('VND'),
  expiresAt: z.iso.datetime({ offset: true }),
});

export const paymentId = z.uuid();
export const refundPaymentRequest = z.strictObject({
  bookingId: z.uuid(),
  reason: z.string().min(1).max(200),
});

export const idempotencyKey = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);
export const checkoutToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const checkoutResult = z.strictObject({ result: z.enum(['succeeded', 'failed']) });

export const paymentCreated = z.strictObject({
  data: z.strictObject({
    paymentId: z.uuid(),
    checkoutUrl: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});

export const paymentRefunded = z.strictObject({
  data: z.strictObject({
    paymentId: z.uuid(),
    bookingId: z.uuid(),
    status: z.literal('refunded'),
    refundedAt: z.iso.datetime(),
  }),
});
