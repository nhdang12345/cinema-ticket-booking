import { z } from 'zod';
import { emailAccepted, emailRequest, idempotencyKey } from './email-schema.js';
import { apiKeyHeader } from './service-auth.js';

export const apiBasePath = '/api';
export const emailPath = '/internal/notifications/email';
export const idempotencyHeader = 'Idempotency-Key';

function json(schema) {
  const { $schema, ...converted } = z.toJSONSchema(schema, { io: 'input' });
  return { 'application/json': { schema: converted } };
}

const error = z.strictObject({ error: z.strictObject({ code: z.string(), message: z.string() }) });
const errorResponse = (description) => ({ description, content: json(error) });

export function buildNotificationOpenApi() {
  return {
    openapi: '3.1.0',
    info: { title: 'Cinema Notification API', version: '0.1.0' },
    servers: [{ url: apiBasePath }],
    paths: {
      [emailPath]: {
        post: {
          operationId: 'queueEmail',
          summary: 'Xếp hàng gửi email xác thực, đặt lại mật khẩu hoặc vé QR',
          security: [{ serviceApiKey: [], serviceToken: [] }],
          parameters: [{
            in: 'header', name: idempotencyHeader, required: true,
            schema: json(idempotencyKey)['application/json'].schema,
          }],
          requestBody: { required: true, content: json(emailRequest) },
          responses: {
            202: { description: 'Đã lưu yêu cầu gửi email', content: json(emailAccepted) },
            400: errorResponse('JSON, payload hoặc idempotency key không hợp lệ'),
            401: errorResponse('API key hoặc token service không hợp lệ'),
            403: errorResponse('Token thiếu scope của mẫu email'),
            409: errorResponse('Khóa đã được dùng với payload khác'),
            413: errorResponse('Body vượt giới hạn'),
            500: errorResponse('Không lưu được yêu cầu gửi email'),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        serviceApiKey: { type: 'apiKey', in: 'header', name: apiKeyHeader },
        serviceToken: {
          type: 'http', scheme: 'bearer', bearerFormat: 'JWT',
          description: 'Token Ed25519 hạn 60 giây, aud cinema-notification, scope email:verification, email:password-reset hoặc email:ticket',
        },
      },
    },
  };
}
