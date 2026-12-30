import { z } from 'zod';
import {
  checkoutResult,
  checkoutToken,
  createPaymentRequest,
  idempotencyKey,
  paymentCreated,
  paymentId,
  paymentRefunded,
  refundPaymentRequest,
} from './payment-schema.js';
import { apiKeyHeader } from './service-auth.js';

export const apiBasePath = '/api';
export const paymentSessionsPath = '/internal/payment-sessions';
export const paymentRefundsPath = '/internal/payments/{paymentId}/refunds';
export const checkoutPath = '/checkout';
export const idempotencyHeader = 'Idempotency-Key';

function toJsonSchema(schema) {
  const { $schema, ...properties } = z.toJSONSchema(schema, { io: 'input' });
  return properties;
}

function json(schema) {
  return { 'application/json': { schema: toJsonSchema(schema) } };
}

const error = z.strictObject({ error: z.strictObject({ code: z.string(), message: z.string() }) });
const errorResponse = (description) => ({ description, content: json(error) });
const invalidSession = errorResponse('Không tìm thấy phiên thanh toán');

export function buildPaymentOpenApi() {
  return {
    openapi: '3.1.0',
    info: { title: 'Cinema Payment API', version: '0.1.0' },
    servers: [{ url: apiBasePath }],
    paths: {
      [paymentSessionsPath]: {
        post: {
          operationId: 'createPaymentSession',
          summary: 'Tạo hoặc đọc lại phiên thanh toán giả lập',
          security: [{ serviceApiKey: [], serviceToken: [] }],
          parameters: [{ in: 'header', name: idempotencyHeader, required: true, schema: toJsonSchema(idempotencyKey) }],
          requestBody: { required: true, content: json(createPaymentRequest) },
          responses: {
            201: { description: 'Phiên thanh toán', content: json(paymentCreated) },
            400: errorResponse('Phiên yêu cầu hoặc Idempotency-Key không hợp lệ'),
            401: errorResponse('API key hoặc token service không hợp lệ'),
            403: errorResponse('Token thiếu scope payments:create'),
            409: errorResponse('Khóa gửi lặp có dữ liệu khác, đơn đã có phiên hoặc đã quá hạn thanh toán'),
            413: errorResponse('Body vượt kích thước cho phép'),
            500: errorResponse('Lỗi dịch vụ'),
          },
        },
      },
      [paymentRefundsPath]: {
        post: {
          operationId: 'refundPayment',
          summary: 'Hoàn toàn bộ tiền giả lập',
          description: 'Mỗi thanh toán hoàn một lần. Gọi lặp trả cùng kết quả với mọi Idempotency-Key.',
          security: [{ serviceApiKey: [], serviceToken: [] }],
          parameters: [
            { in: 'path', name: 'paymentId', required: true, schema: toJsonSchema(paymentId) },
            { in: 'header', name: idempotencyHeader, required: true, schema: toJsonSchema(idempotencyKey) },
          ],
          requestBody: { required: true, content: json(refundPaymentRequest) },
          responses: {
            200: { description: 'Thanh toán đã hoàn', content: json(paymentRefunded) },
            400: errorResponse('Dữ liệu hoàn tiền hoặc Idempotency-Key không hợp lệ'),
            401: errorResponse('API key hoặc token service không hợp lệ'),
            403: errorResponse('Token thiếu scope payments:refund'),
            404: errorResponse('Không tìm thấy thanh toán khớp với đơn đặt vé'),
            409: errorResponse('Thanh toán chưa thành công nên không thể hoàn'),
            413: errorResponse('Body vượt kích thước cho phép'),
            500: errorResponse('Lỗi dịch vụ'),
          },
        },
      },
      [`${checkoutPath}/{checkoutToken}`]: {
        parameters: [{ in: 'path', name: 'checkoutToken', required: true, schema: toJsonSchema(checkoutToken) }],
        get: {
          operationId: 'getPaymentCheckout',
          summary: 'Hiển thị trang thanh toán giả lập',
          security: [],
          responses: {
            200: { description: 'Trang thanh toán', content: { 'text/html': { schema: { type: 'string' } } } },
            404: invalidSession,
            500: errorResponse('Lỗi dịch vụ'),
          },
        },
        post: {
          operationId: 'submitPaymentCheckout',
          summary: 'Lưu kết quả thanh toán giả lập',
          description: 'Yêu cầu trình duyệt phải đến từ cùng origin với trang thanh toán.',
          security: [],
          requestBody: {
            required: true,
            content: { 'application/x-www-form-urlencoded': { schema: toJsonSchema(checkoutResult) } },
          },
          responses: {
            303: {
              description: 'Quay về trang kết quả theo cấu hình',
              headers: { Location: { schema: { type: 'string', format: 'uri' } } },
            },
            400: errorResponse('Kết quả mô phỏng không hợp lệ'),
            403: errorResponse('Origin gửi biểu mẫu không được phép'),
            404: invalidSession,
            413: errorResponse('Body vượt kích thước cho phép'),
            415: errorResponse('Biểu mẫu gửi sai Content-Type'),
            500: errorResponse('Lỗi dịch vụ'),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        serviceApiKey: { type: 'apiKey', in: 'header', name: apiKeyHeader },
        serviceToken: {
          type: 'http', scheme: 'bearer', bearerFormat: 'JWT',
          description: 'Token Ed25519 hạn 60 giây, aud cinema-payment, scope payments:create hoặc payments:refund',
        },
      },
    },
  };
}
