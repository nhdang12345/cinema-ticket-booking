import { signServiceToken } from '../../service-token.js';
import { dataDto, paymentSessionDto } from './schemas.js';

const requestTimeoutMs = 5000;

/**
 * Client gọi Payment và Notification. createSession trả phiên hoặc ném lỗi;
 * refund và sendTicketEmail trả HTTP status, chỉ ném lỗi khi không gọi được.
 */
export function createServiceClients({ config, logger }) {
  const privateKey = config.SERVICE_AUTH_PRIVATE_KEY;

  function createPost({ name, serviceUrl, apiKey, audience }) {
    return async (path, { scope, idempotencyKey, body }) => {
      if (!apiKey || !privateKey) {
        logger?.warn(`Thiếu API key hoặc SERVICE_AUTH_PRIVATE_KEY để gọi ${name}`);
        throw new Error(`Chưa cấu hình ${name}`);
      }
      try {
        return await fetch(new URL(path, serviceUrl), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Api-Key': apiKey,
            Authorization: `Bearer ${await signServiceToken(privateKey, { audience, scope })}`,
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(requestTimeoutMs),
        });
      } catch {
        logger?.warn(`Không gọi được ${name}`);
        throw new Error(`Không gọi được ${name}`);
      }
    };
  }

  const postPayment = createPost({
    name: 'Payment', serviceUrl: config.PAYMENT_SERVICE_URL,
    apiKey: config.PAYMENT_API_KEY, audience: 'cinema-payment',
  });
  const postNotification = createPost({
    name: 'Notification', serviceUrl: config.NOTIFICATION_SERVICE_URL,
    apiKey: config.NOTIFICATION_API_KEY, audience: 'cinema-notification',
  });

  async function readStatus(response) {
    await response.body?.cancel();
    return response.status;
  }

  return {
    payment: {
      async createSession({ bookingId, amount, expiresAt }) {
        const response = await postPayment('/api/internal/payment-sessions', {
          scope: 'payments:create',
          idempotencyKey: `booking:${bookingId}`,
          body: { bookingId, amount, currency: 'VND', expiresAt },
        });
        if (response.status !== 201) {
          const status = await readStatus(response);
          logger?.warn({ status }, 'Payment không tạo phiên thanh toán');
          throw new Error('Payment không tạo phiên thanh toán');
        }
        try {
          return dataDto(paymentSessionDto).parse(await response.json()).data;
        } catch {
          logger?.warn('Payment trả phiên thanh toán không hợp lệ');
          throw new Error('Payment trả phiên thanh toán không hợp lệ');
        }
      },

      async refund({ paymentId, bookingId, reason }) {
        return readStatus(await postPayment(`/api/internal/payments/${paymentId}/refunds`, {
          scope: 'payments:refund',
          idempotencyKey: `refund:${paymentId}`,
          body: { bookingId, reason },
        }));
      },
    },

    notification: {
      async sendTicketEmail({ bookingId, recipient, data }) {
        return readStatus(await postNotification('/api/internal/notifications/email', {
          scope: 'email:ticket',
          idempotencyKey: `ticket-email:${bookingId}`,
          body: { template: 'ticket', recipient, data },
        }));
      },
    },
  };
}
