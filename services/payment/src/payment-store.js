import { randomBytes, randomUUID } from 'node:crypto';

const expireBatchSize = 50;

function toSession(row) {
  return {
    paymentId: row.id,
    bookingId: row.booking_id,
    amount: row.amount,
    currency: row.currency,
    expiresAt: row.expires_at.toISOString(),
    status: row.status,
    checkoutToken: row.checkout_token,
  };
}

function conflict(code, message) {
  return Object.assign(new Error(message), { status: 409, code });
}

async function databaseTime(trx) {
  const { rows: [{ now }] } = await trx.raw('select clock_timestamp() as now');
  return now;
}

async function transition(trx, row, status, now) {
  const eventId = randomUUID();
  await trx('payment_sessions').where({ id: row.id }).update({ status, finished_at: now });
  await trx('payment_events').insert({
    id: eventId,
    payment_id: row.id,
    created_at: now,
    payload: {
      eventId,
      type: `payment.${status}`,
      paymentId: row.id,
      bookingId: row.booking_id,
      amount: row.amount,
      currency: row.currency,
      occurredAt: now.toISOString(),
    },
  });
  return { ...row, status };
}

async function readLockedSession(db, checkoutToken, result) {
  return db.transaction(async (trx) => {
    const row = await trx('payment_sessions').where({ checkout_token: checkoutToken }).forUpdate().first();
    if (!row) return null;
    if (row.status !== 'pending') return toSession(row);

    const now = await databaseTime(trx);
    const status = row.expires_at <= now ? 'expired' : result;
    return toSession(status ? await transition(trx, row, status, now) : row);
  });
}

export function createPaymentStore(db) {
  return {
    async createSession(input, idempotencyKey) {
      const bookingId = input.bookingId.toLowerCase();
      const expiresAt = new Date(input.expiresAt).toISOString();

      return db.transaction(async (trx) => {
        const [inserted] = await trx('payment_sessions').insert({
          id: randomUUID(),
          booking_id: bookingId,
          idempotency_key: idempotencyKey,
          checkout_token: randomBytes(32).toString('base64url'),
          amount: input.amount,
          currency: input.currency,
          expires_at: expiresAt,
        }).onConflict().ignore().returning('*');
        if (inserted) {
          if (inserted.expires_at <= await databaseTime(trx)) {
            throw conflict('PAYMENT_WINDOW_CLOSED', 'Đã hết hạn tạo phiên thanh toán');
          }
          return toSession(inserted);
        }

        const previous = await trx('payment_sessions').where({ idempotency_key: idempotencyKey }).first();
        if (!previous) {
          throw conflict('PAYMENT_ALREADY_EXISTS', 'Đơn đặt vé đã có phiên thanh toán');
        }
        const session = toSession(previous);
        if (session.bookingId !== bookingId || session.amount !== input.amount
          || session.currency !== input.currency || session.expiresAt !== expiresAt) {
          throw conflict('IDEMPOTENCY_CONFLICT', 'Khóa yêu cầu đã được dùng với dữ liệu khác');
        }
        return session;
      });
    },

    getSession(checkoutToken) {
      return readLockedSession(db, checkoutToken);
    },

    finishSession(checkoutToken, result) {
      return readLockedSession(db, checkoutToken, result);
    },

    async refundPayment(paymentId, { bookingId, reason }) {
      return db.transaction(async (trx) => {
        const row = await trx('payment_sessions')
          .where({ id: paymentId, booking_id: bookingId }).forUpdate().first();
        if (!row) return null;
        if (row.status !== 'succeeded') {
          throw conflict('PAYMENT_NOT_REFUNDABLE', 'Chỉ hoàn tiền được cho thanh toán đã thành công');
        }

        let refundedAt = row.refunded_at;
        if (!refundedAt) {
          refundedAt = await databaseTime(trx);
          await trx('payment_sessions').where({ id: row.id })
            .update({ refunded_at: refundedAt, refund_reason: reason });
        }
        return {
          paymentId: row.id,
          bookingId: row.booking_id,
          status: 'refunded',
          refundedAt: refundedAt.toISOString(),
        };
      });
    },

    async expirePending() {
      return db.transaction(async (trx) => {
        const now = await databaseTime(trx);
        const rows = await trx('payment_sessions').where({ status: 'pending' })
          .where('expires_at', '<=', now).orderBy('expires_at').orderBy('id')
          .limit(expireBatchSize).forUpdate().skipLocked();
        for (const row of rows) await transition(trx, row, 'expired', now);
        return rows.length;
      });
    },
  };
}
