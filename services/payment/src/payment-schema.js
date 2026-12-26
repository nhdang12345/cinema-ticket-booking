import { z } from 'zod';

export const createPaymentRequest = z.strictObject({
  bookingId: z.uuid(),
  amount: z.number().int().min(1).max(2147483647),
  currency: z.literal('VND'),
  expiresAt: z.iso.datetime({ offset: true }),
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
