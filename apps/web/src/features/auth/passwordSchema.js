import { z } from 'zod';

export const newPasswordSchema = z.string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    'Mật khẩu tối đa 72 byte UTF-8',
  );
