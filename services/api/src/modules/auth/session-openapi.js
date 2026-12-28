import { z } from 'zod';
import { REFRESH_COOKIE_NAME } from './auth.controller.js';
import { loginSchema, resendVerificationSchema, verifyEmailSchema } from './auth.schemas.js';

function json(schema) {
  const { $schema, ...converted } = z.toJSONSchema(schema, { io: 'input' });
  return { 'application/json': { schema: converted } };
}

const requestBody = (schema) => ({ required: true, content: json(schema) });
const ok = (description, schema) => ({ description, content: json(schema) });
const error = { $ref: '#/components/responses/ApiError' };
const origin = { $ref: '#/components/parameters/Origin' };

const safeUser = z.object({
  id: z.uuid(),
  email: z.email(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: z.enum(['customer', 'staff', 'manager', 'admin']),
  cinemaId: z.uuid().nullable(),
  emailVerifiedAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const sessionResponse = {
  ...ok('Phiên đăng nhập và thông tin người dùng', z.object({ accessToken: z.string(), user: safeUser })),
  headers: {
    'Set-Cookie': {
      description: 'Cấp cookie refresh_token với HttpOnly, SameSite=Strict và Secure khi cấu hình HTTPS.',
      schema: { type: 'string' },
    },
  },
};

const auth = (operationId, summary, fields) => ({
  operationId, summary, tags: ['Auth'], security: [], ...fields,
});

export function buildAuthSessionOpenApi() {
  return {
    paths: {
      '/auth/login': {
        post: auth('loginAccount', 'Đăng nhập', {
          requestBody: requestBody(loginSchema),
          responses: { 200: sessionResponse, 400: error, 401: error, 403: error, 429: error },
        }),
      },
      '/auth/refresh': {
        post: auth('refreshSession', 'Làm mới phiên đăng nhập', {
          description: 'Dùng cookie refresh_token để cấp access token mới và xoay vòng cookie. Xóa cookie khi refresh thất bại.',
          security: [{ refreshCookie: [] }],
          parameters: [origin],
          responses: { 200: sessionResponse, 401: error, 403: error, 429: error },
        }),
      },
      '/auth/logout': {
        post: auth('logoutSession', 'Đăng xuất phiên hiện tại', {
          description: 'Thu hồi nhóm refresh token của phiên hiện tại nếu có. Vẫn trả 204 khi cookie không có.',
          parameters: [
            origin,
            { in: 'cookie', name: REFRESH_COOKIE_NAME, required: false, schema: { type: 'string' } },
          ],
          responses: {
            204: {
              description: 'Đã xử lý đăng xuất phiên hiện tại và yêu cầu trình duyệt xóa cookie.',
              headers: { 'Set-Cookie': { description: 'Xóa cookie refresh_token.', schema: { type: 'string' } } },
            },
            403: error,
            429: error,
          },
        }),
      },
      '/auth/me': {
        get: auth('getCurrentUser', 'Lấy hồ sơ của người đang đăng nhập', {
          security: [{ bearerAuth: [] }],
          responses: { 200: ok('Hồ sơ hiện tại', z.object({ user: safeUser })), 401: error, 429: error },
        }),
      },
      '/auth/verify-email': {
        post: auth('verifyAccountEmail', 'Xác thực địa chỉ email bằng token', {
          requestBody: requestBody(verifyEmailSchema),
          responses: {
            200: ok('Trạng thái xác thực', z.object({ verified: z.boolean(), alreadyVerified: z.boolean() })),
            400: error,
            429: error,
          },
        }),
      },
      '/auth/resend-verification': {
        post: auth('resendAccountVerification', 'Yêu cầu gửi lại liên kết xác thực', {
          requestBody: requestBody(resendVerificationSchema),
          responses: {
            200: ok('Phản hồi chung cho mọi email hợp lệ', z.object({ message: z.string() })),
            400: error,
            429: error,
          },
        }),
      },
    },
    components: {
      securitySchemes: { refreshCookie: { type: 'apiKey', in: 'cookie', name: REFRESH_COOKIE_NAME } },
    },
  };
}
