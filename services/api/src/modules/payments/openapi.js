import { z } from 'zod';
import { signatureHeader, timestampHeader, webhookPath } from './router.js';
import { paymentEvent } from './schemas.js';

export function buildPaymentWebhookOpenApi() {
  const { $schema, ...schema } = z.toJSONSchema(paymentEvent, { io: 'input' });
  const error = { $ref: '#/components/responses/ApiError' };

  return {
    tags: [{ name: 'Payments', description: 'Nhận kết quả từ service thanh toán' }],
    paths: {
      [webhookPath]: {
        post: {
          operationId: 'receivePaymentWebhook',
          summary: 'Nhận sự kiện thanh toán có chữ ký',
          description: 'Chữ ký là HMAC-SHA256 trên timestamp, dấu chấm và raw body. '
            + 'Thời điểm ký được lệch tối đa 5 phút. Gửi lại cùng sự kiện trả 204. '
            + 'Lỗi 5xx nghĩa là sự kiện chưa được lưu, Payment cần gửi lại.',
          tags: ['Payments'],
          security: [],
          parameters: [
            {
              name: timestampHeader, in: 'header', required: true,
              description: 'Thời điểm ký, Unix giây', schema: { type: 'string', pattern: '^\\d{1,12}$' },
            },
            {
              name: signatureHeader, in: 'header', required: true,
              description: 'HMAC-SHA256 dạng hex', schema: { type: 'string', pattern: '^[0-9a-fA-F]{64}$' },
            },
          ],
          requestBody: { required: true, content: { 'application/json': { schema } } },
          responses: {
            204: { description: 'Đã lưu sự kiện hoặc đã nhận trước đó' },
            400: error,
            401: error,
            409: error,
            413: error,
            500: error,
            503: error,
          },
        },
      },
    },
  };
}
