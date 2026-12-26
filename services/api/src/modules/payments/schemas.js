import { z } from 'zod';

const id = z.uuid().toLowerCase();

export const paymentEvent = z.strictObject({
  eventId: id,
  type: z.enum(['payment.succeeded', 'payment.failed', 'payment.expired']),
  paymentId: id,
  bookingId: id,
  amount: z.number().int().min(1).max(2147483647),
  currency: z.literal('VND'),
  occurredAt: z.iso.datetime({ offset: true }),
});
