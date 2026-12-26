import { AppError } from '../../utils/errors.js';

export function createPaymentEventService(db) {
  return {
    /** Lưu sự kiện đúng một lần. Nhận lại cùng nội dung là hợp lệ, khác nội dung là xung đột. */
    async record(event) {
      const inserted = await db('payment_webhook_events')
        .insert({ event_id: event.eventId, payload: event })
        .onConflict('event_id').ignore().returning('event_id');
      if (inserted.length > 0) return;

      // jsonb so sánh theo giá trị nên thứ tự trường không ảnh hưởng.
      const same = await db('payment_webhook_events')
        .where({ event_id: event.eventId })
        .whereRaw('payload = ?::jsonb', [JSON.stringify(event)])
        .first('event_id');
      if (!same) {
        throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Mã sự kiện đã được dùng với nội dung khác');
      }
    },
  };
}
