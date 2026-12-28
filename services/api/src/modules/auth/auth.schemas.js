import { z } from 'zod';

const newPasswordSchema = z.string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Mật khẩu tối đa 72 byte UTF-8',
  );

export const registerSchema = z.object({
  email: z
    .string({ required_error: 'Email là bắt buộc' })
    .trim()
    .toLowerCase()
    .email('Email không hợp lệ')
    .max(254, 'Email tối đa 254 ký tự'),
  password: newPasswordSchema,
  fullName: z
    .string({ required_error: 'Họ tên là bắt buộc' })
    .trim()
    .min(1, 'Họ tên không được để trống')
    .max(150, 'Họ tên tối đa 150 ký tự'),
  phone: z
    .string()
    .trim()
    .max(20, 'Số điện thoại tối đa 20 ký tự')
    .optional(),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email là bắt buộc' })
    .trim()
    .toLowerCase()
    .email('Email không hợp lệ'),
  password: z
    .string({ required_error: 'Mật khẩu là bắt buộc' })
    .min(1, 'Mật khẩu không được để trống')
    .max(128, 'Mật khẩu tối đa 128 ký tự'),
});

/**
 * Chuyển bản ghi user từ CSDL sang DTO an toàn, tuyệt đối không trả password_hash.
 * @param {Record<string, any>} user
 */
export function toSafeUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone ?? null,
    role: user.role,
    cinemaId: user.cinema_id ?? null,
    emailVerifiedAt: user.email_verified_at ?? null,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

export function toAdminUser(user) {
  return {
    ...toSafeUser(user),
    lockedAt: user.locked_at ?? null,
  };
}

export const verifyEmailSchema = z.object({
  token: z.string({ required_error: 'Token xác thực là bắt buộc' }).trim().min(1, 'Token không hợp lệ'),
});

export const resendVerificationSchema = z.object({
  email: z
    .string({ required_error: 'Email là bắt buộc' })
    .trim()
    .toLowerCase()
    .email('Email không hợp lệ'),
});

export const forgotPasswordSchema = z.strictObject({
  email: registerSchema.shape.email,
});

export const resetPasswordSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Liên kết đặt lại mật khẩu không hợp lệ'),
  newPassword: newPasswordSchema.describe('Tối thiểu 8 ký tự, tối đa 72 byte UTF-8.'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
  newPassword: newPasswordSchema,
});

export const lockUserParamsSchema = z.object({
  userId: z.uuid(),
});

const positivePageNumber = (max) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().max(max));

export const listUsersQuerySchema = z.strictObject({
  page: positivePageNumber(2147483647).prefault('1'),
  pageSize: positivePageNumber(100).prefault('20'),
  q: z.string().trim().max(100).optional(),
  role: z.enum(['customer', 'staff', 'manager', 'admin']).optional(),
  cinemaId: z.uuid().optional(),
  status: z.enum(['active', 'locked']).optional(),
});

export const updateUserAccessSchema = z.discriminatedUnion('role', [
  z.strictObject({
    role: z.literal('customer'),
    cinemaId: z.null(),
  }),
  z.strictObject({
    role: z.enum(['staff', 'manager']),
    cinemaId: z.uuid().transform((id) => id.toLowerCase()),
  }),
]);
