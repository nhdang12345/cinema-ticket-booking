import { deactivateClaims } from '../holds/service.js';
import { readClock } from '../showtimes/filters.js';
import { createTicketToken, loadBooking, lockBooking, toShowtimeDto } from './model.js';

const expireBatchSize = 50;

export function createBookingJobs(db, { clients, ticketSecret, now }) {
  const tokenFor = createTicketToken(ticketSecret);

  // Đặt lịch thử lại ngay khi nhận việc: nếu process dừng giữa chừng, việc tự tới hạn lần nữa.
  // Chờ 15 giây rồi gấp đôi, tối đa 16 phút.
  async function claim() {
    const currentTime = await readClock(db, now);
    const { rows: [job] } = await db.raw(`
      UPDATE booking_jobs
      SET attempts = attempts + 1,
          next_attempt_at = ?::timestamptz + 15 * power(2, least(attempts, 6)) * interval '1 second'
      WHERE (booking_id, kind) = (
        SELECT booking_id, kind FROM booking_jobs
        WHERE finished_at IS NULL AND next_attempt_at <= ?::timestamptz
        ORDER BY next_attempt_at, booking_id, kind
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING booking_id, kind, attempts
    `, [currentTime, currentTime]);
    return job;
  }

  async function finish(trx, job) {
    await trx('booking_jobs').where({ booking_id: job.booking_id, kind: job.kind })
      .update({ finished_at: await readClock(trx, now) });
  }

  // Lỗi mạng, timeout hoặc thiếu cấu hình: giữ việc cho lần thử kế tiếp.
  const statusOf = (request) => request.catch(() => null);

  async function sendTicketEmail(job) {
    const booking = await loadBooking(db, { 'b.id': job.booking_id });
    // Đơn đã hủy thì vé không còn hiệu lực, không gửi nữa.
    if (booking.row.status !== 'confirmed') {
      await finish(db, job);
      return { status: null, finished: true };
    }
    const { movieTitle, cinemaName, roomName, startsAt } = toShowtimeDto(booking.row);
    const status = await statusOf(clients.notification.sendTicketEmail({
      bookingId: job.booking_id,
      recipient: booking.row.contact_email,
      data: {
        bookingCode: booking.row.booking_code,
        showtime: { movieTitle, cinemaName, roomName, startsAt },
        tickets: booking.tickets.map((ticket) => ({ seatLabel: ticket.seat_label, qrToken: tokenFor(ticket.id) })),
      },
    }));
    const finished = status === 202;
    if (finished) await finish(db, job);
    return { status, finished };
  }

  async function refund(job) {
    const booking = await db('bookings').where({ id: job.booking_id }).first();
    const status = await statusOf(clients.payment.refund({
      paymentId: booking.payment_id, bookingId: booking.id,
      reason: booking.status === 'cancelled' ? 'Đơn đã hủy' : 'Thanh toán về khi đơn đã đóng',
    }));
    const refundStatus = { 200: 'refunded', 404: 'failed', 409: 'failed' }[status];
    if (!refundStatus) return { status, finished: false };
    await db.transaction(async (trx) => {
      await lockBooking(trx, { id: booking.id });
      await trx('bookings').where({ id: booking.id, refund_status: 'pending' }).update({ refund_status: refundStatus });
      await finish(trx, job);
    });
    return { status, finished: true };
  }

  const handlers = { ticket_email: sendTicketEmail, refund };

  return {
    /** Xử lý một việc tới hạn; null nếu không có việc nào. */
    async runNext() {
      const job = await claim();
      if (!job) return null;
      const result = await handlers[job.kind](job);
      return { bookingId: job.booking_id, kind: job.kind, attempts: job.attempts, ...result };
    },

    /** Đóng đơn quá hạn thanh toán và nhả ghế, trả số đơn đã đóng. */
    async expireDue() {
      let total = 0;
      let count;
      do {
        count = await db.transaction(async (trx) => {
          const rows = await trx('bookings').where({ status: 'pending_payment' })
            .where('payment_expires_at', '<=', await readClock(trx, now))
            .orderBy('payment_expires_at').orderBy('id').limit(expireBatchSize)
            .forUpdate().skipLocked().select('id', 'hold_id');
          if (!rows.length) return 0;
          const holdIds = rows.map((row) => row.hold_id);
          await trx('bookings').whereIn('id', rows.map((row) => row.id)).update({ status: 'expired' });
          // Nhả cả lô một lần theo seat_id; nhả từng đơn có thể khóa chéo với request giữ ghế mới.
          await trx('seat_holds').whereIn('id', holdIds).orderBy('id').forUpdate().select('id');
          await deactivateClaims(trx, (query) => query.whereIn('hold_id', holdIds));
          return rows.length;
        });
        total += count;
      } while (count === expireBatchSize);
      return total;
    },
  };
}

// Mỗi vòng lặp chỉ có một lượt chạy tại một thời điểm trong process; SKIP LOCKED phối hợp các process khác.
export function startBookingWorker({ jobs, logger, pollMs = 1000, expireMs = 30_000 }) {
  let stopped = false;

  function repeat(task, idleMs, errorMessage) {
    let timer;
    let active;
    function tick() {
      active = Promise.resolve().then(task)
        .catch((err) => logger.error({ err }, errorMessage))
        .then((result) => {
          if (!stopped) timer = setTimeout(tick, result?.finished ? 0 : idleMs);
        });
    }
    tick();
    return () => {
      clearTimeout(timer);
      return active;
    };
  }

  const stops = [
    repeat(async () => {
      const result = await jobs.runNext();
      if (result && !result.finished) logger.warn(result, 'Chưa xong việc của đơn, sẽ thử lại');
      else if (result?.kind === 'refund' && result.status !== 200) logger.warn(result, 'Hoàn tiền thất bại, cần xử lý tay');
      return result;
    }, pollMs, 'Không thể xử lý hàng đợi của đơn'),
    repeat(() => jobs.expireDue(), expireMs, 'Không thể đóng các đơn quá hạn'),
  ];

  return {
    async stop() {
      stopped = true;
      await Promise.all(stops.map((stop) => stop()));
    },
  };
}
