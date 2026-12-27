import { createHash, randomUUID } from 'node:crypto';

const maxAttempts = 3;

export function createEmailQueue(db, sendEmail) {
  return {
    async enqueue(key, payload) {
      const payloadHash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
      const [inserted] = await db('email_jobs').insert({
        id: randomUUID(), idempotency_key: key, payload_hash: payloadHash, payload,
      }).onConflict('idempotency_key').ignore().returning(['id', 'status']);

      if (inserted) return { notificationId: inserted.id, status: inserted.status };

      const existing = await db('email_jobs')
        .where({ idempotency_key: key }).first('id', 'status', 'payload_hash');
      if (existing.payload_hash !== payloadHash) return null;
      return { notificationId: existing.id, status: existing.status };
    },

    async deliverNext() {
      return db.transaction(async (trx) => {
        // Giữ khóa tới khi cập nhật trạng thái để các worker không gửi cùng một hàng đợi.
        const job = await trx('email_jobs').where({ status: 'queued' })
          .where('next_attempt_at', '<=', trx.fn.now()).orderBy('next_attempt_at').orderBy('id')
          .forUpdate().skipLocked().first('id', 'attempts', 'payload');
        if (!job) return null;

        const attempts = job.attempts + 1;
        let status = 'sent';
        let reason;
        try {
          await sendEmail(job.payload, job.id);
        } catch (err) {
          reason = err.code ?? err.name;
          status = attempts < maxAttempts ? 'queued' : 'failed';
        }

        await trx('email_jobs').where({ id: job.id }).update({
          attempts,
          status,
          ...(status === 'queued'
            ? { next_attempt_at: trx.raw("clock_timestamp() + (? * interval '1 second')", [15 * attempts]) }
            : { payload: null }),
        });
        return { notificationId: job.id, attempts, status, ...(reason && { reason }) };
      });
    },
  };
}

export function startEmailWorker(queue, logger) {
  let running = true;
  let timer;
  let active;

  function tick() {
    active = queue.deliverNext()
      .then((result) => {
        if (result?.status === 'queued' || result?.status === 'failed') {
          logger.warn(result, 'Email delivery unsuccessful');
        }
      })
      .catch(() => logger.error('Email queue processing failed'))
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
