import { createHmac } from 'node:crypto';

const requestTimeoutMs = 5000;

export function signWebhook(secret, timestamp, body) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function createWebhookSender({ url, secret }) {
  return async (payload) => {
    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Timestamp': timestamp,
        'X-Webhook-Signature': signWebhook(secret, timestamp, body),
        'X-Request-Id': payload.eventId,
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    await response.body?.cancel();
    return response.status;
  };
}

export function createWebhookQueue(db, send) {
  return {
    async deliverNext() {
      // Đặt lịch thử lại ngay khi nhận việc. Nếu tiến trình dừng giữa chừng, sự kiện tự tới hạn lần nữa.
      // Chờ 15 giây rồi gấp đôi, tối đa 16 phút, và thử tới khi Core chấp nhận.
      const { rows: [event] } = await db.raw(`
        update payment_events
        set attempts = attempts + 1,
            next_attempt_at = clock_timestamp()
              + 15 * power(2, least(attempts, 6)) * interval '1 second'
        where id = (
          select id from payment_events
          where delivered_at is null and next_attempt_at <= clock_timestamp()
          order by next_attempt_at, id
          limit 1
          for update skip locked
        )
        returning id, attempts, payload
      `);
      if (!event) return null;

      let status = null;
      try {
        status = await send(event.payload);
      } catch {
        // Lỗi mạng hoặc timeout: giữ sự kiện cho lần thử kế tiếp.
      }

      const delivered = status === 204;
      if (delivered) {
        await db('payment_events').where({ id: event.id })
          .update({ delivered_at: db.raw('clock_timestamp()') });
      }
      return { eventId: event.id, attempts: event.attempts, status, delivered };
    },
  };
}

export function startWebhookWorker(queue, logger) {
  let running = true;
  let timer;
  let active;

  function tick() {
    active = queue.deliverNext()
      .then((result) => {
        if (result && !result.delivered) logger.warn(result, 'Core chưa nhận webhook thanh toán');
      })
      .catch(() => logger.error('Không thể xử lý hàng đợi webhook thanh toán'))
      .finally(() => {
        if (running) timer = setTimeout(tick, 500);
      });
  }

  tick();
  return async () => {
    running = false;
    clearTimeout(timer);
    await active;
  };
}
