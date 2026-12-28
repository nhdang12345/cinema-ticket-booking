import { z } from 'zod';
import { forgotPasswordSchema, resetPasswordSchema } from './auth.schemas.js';

function json(schema) {
  const { $schema, ...converted } = z.toJSONSchema(schema, { io: 'input' });
  return { 'application/json': { schema: converted } };
}

const error = { $ref: '#/components/responses/ApiError' };

export function buildPasswordResetOpenApi() {
  return {
    tags: [{ name: 'Auth', description: 'Khôi phục mật khẩu tài khoản' }],
    paths: {
      '/auth/forgot-password': {
        post: {
          operationId: 'requestPasswordReset',
          tags: ['Auth'],
          security: [],
          summary: 'Yêu cầu liên kết đặt lại mật khẩu',
          requestBody: { required: true, content: json(forgotPasswordSchema) },
          responses: {
            202: {
              description: 'Đã tiếp nhận yêu cầu. Phản hồi giống nhau với mọi email hợp lệ.',
              content: json(z.object({ message: z.string() })),
            },
            400: error,
            429: error,
          },
        },
      },
      '/auth/reset-password': {
        post: {
          operationId: 'resetPassword',
          tags: ['Auth'],
          security: [],
          summary: 'Đặt lại mật khẩu bằng liên kết dùng một lần',
          parameters: [{
            name: 'Origin',
            in: 'header',
            required: true,
            description: 'Origin của ứng dụng web được phép.',
            schema: { type: 'string' },
          }],
          requestBody: { required: true, content: json(resetPasswordSchema) },
          responses: {
            204: {
              description: 'Đã đặt mật khẩu mới và thu hồi mọi refresh token cùng các liên kết đặt lại còn hiệu lực.',
            },
            400: error,
            403: error,
            429: error,
          },
        },
      },
    },
  };
}
