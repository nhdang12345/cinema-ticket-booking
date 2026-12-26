import { z } from 'zod';
import { emailAccepted, emailRequest, idempotencyKey } from './email-schema.js';

export const apiBasePath = '/api';
export const emailPath = '/internal/notifications/email';
export const apiKeyHeader = 'X-Service-Api-Key';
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
          summary: 'Xếp hàng gửi email xác thực hoặc vé QR',
          security: [{ serviceApiKey: [] }],
          parameters: [{
            in: 'header', name: idempotencyHeader, required: true,
            schema: json(idempotencyKey)['application/json'].schema,
          }],
          requestBody: { required: true, content: json(emailRequest) },
          responses: {
            202: { description: 'Đã lưu yêu cầu gửi email', content: json(emailAccepted) },
            400: errorResponse('JSON, payload hoặc idempotency key không hợp lệ'),
            401: errorResponse('Thiếu hoặc sai API key'),
            409: errorResponse('Khóa đã được dùng với payload khác'),
            413: errorResponse('Body vượt giới hạn'),
            500: errorResponse('Không lưu được yêu cầu gửi email'),
          },
        },
      },
    },
    components: {
      securitySchemes: { serviceApiKey: { type: 'apiKey', in: 'header', name: apiKeyHeader } },
    },
  };
}
