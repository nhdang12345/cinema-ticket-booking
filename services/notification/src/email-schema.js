import { z } from 'zod';

const label = z.string().trim().min(1).max(200);
const recipient = z.email().max(254);

export const emailRequest = z.discriminatedUnion('template', [
  z.strictObject({
    template: z.literal('verify_email'),
    recipient,
    data: z.strictObject({
      fullName: label,
      verificationUrl: z.url({ protocol: /^https?$/ }).max(2048),
    }),
  }),
  z.strictObject({
    template: z.literal('password_reset'),
    recipient,
    data: z.strictObject({
      fullName: label,
      resetUrl: z.url({ protocol: /^https?$/ }).max(2048),
    }),
  }),
  z.strictObject({
    template: z.literal('ticket'),
    recipient,
    data: z.strictObject({
      bookingCode: z.string().trim().min(1).max(80),
      showtime: z.strictObject({
        movieTitle: label,
        cinemaName: label,
        roomName: label,
        startsAt: z.iso.datetime({ offset: true }),
      }),
      tickets: z.array(z.strictObject({
        seatLabel: z.string().trim().min(1).max(20),
        qrToken: z.string().min(16).max(256),
      })).min(1).max(8),
    }),
  }),
]);

export const idempotencyKey = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);
export const emailAccepted = z.strictObject({
  data: z.strictObject({
    notificationId: z.uuid(),
    status: z.enum(['queued', 'sent', 'failed']),
  }),
});
