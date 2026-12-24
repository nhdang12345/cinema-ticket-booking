import bcrypt from 'bcrypt';
import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  toSafeUser,
  verifyEmailSchema,
} from '../../src/modules/auth/auth.schemas.js';

describe('bcrypt & auth.schemas', () => {
  it.each([
    ['ASCII', 'a'.repeat(72)],
    ['UTF-8', 'ậ'.repeat(24)],
  ])('áp dụng cùng giới hạn 72 byte cho đăng ký và đổi mật khẩu (%s)', (_, atLimit) => {
    for (const [password, valid] of [[atLimit, true], [atLimit + 'a', false]]) {
      const registration = registerSchema.safeParse({
        email: 'user@example.test', fullName: 'Cinema User', password,
      });
      const change = changePasswordSchema.safeParse({
        currentPassword: 'OldPassword@123', newPassword: password,
      });
      expect(registration.success).toBe(valid);
      expect(change.success).toBe(valid);
    }
  });

  it('bcrypt.hash và bcrypt.compare khớp với mật khẩu đúng', async () => {
    const hash = await bcrypt.hash('Demo@1234', 4);
    expect(hash).not.toBe('Demo@1234');
    await expect(bcrypt.compare('Demo@1234', hash)).resolves.toBe(true);
  });

  it('bcrypt.compare trả về false với mật khẩu sai', async () => {
    const hash = await bcrypt.hash('Demo@1234', 4);
    await expect(bcrypt.compare('WrongPass', hash)).resolves.toBe(false);
  });

  it('registerSchema chuẩn hóa email (trim + lowercase)', () => {
    const parsed = registerSchema.parse({
      email: '  User@Example.COM ',
      password: 'Password123',
      fullName: '  Nguyễn Văn A  ',
    });
    expect(parsed.email).toBe('user@example.com');
    expect(parsed.fullName).toBe('Nguyễn Văn A');
  });

  it('registerSchema từ chối email không hợp lệ', () => {
    const res = registerSchema.safeParse({
      email: 'not-an-email',
      password: 'Password123',
      fullName: 'User',
    });
    expect(res.success).toBe(false);
  });

  it('registerSchema từ chối mật khẩu dưới 8 ký tự', () => {
    const res = registerSchema.safeParse({
      email: 'user@example.com',
      password: '123',
      fullName: 'User',
    });
    expect(res.success).toBe(false);
  });

  it('registerSchema từ chối fullName rỗng', () => {
    const res = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'Password123',
      fullName: '   ',
    });
    expect(res.success).toBe(false);
  });

  it('loginSchema chấp nhận dữ liệu hợp lệ', () => {
    const parsed = loginSchema.parse({
      email: 'ADMIN@CINEMA.LOCAL',
      password: 'Demo@1234',
    });
    expect(parsed.email).toBe('admin@cinema.local');
  });

  it('loginSchema từ chối mật khẩu rỗng', () => {
    const res = loginSchema.safeParse({
      email: 'admin@cinema.local',
      password: '',
    });
    expect(res.success).toBe(false);
  });

  it('toSafeUser loại bỏ password_hash và chỉ giữ các trường cho phép', () => {
    const dto = toSafeUser({
      id: 'u1',
      email: 'a@b.com',
      password_hash: '$2b$10$secret',
      full_name: 'Nguyen Van A',
      phone: '0901234567',
      role: 'customer',
      cinema_id: null,
      email_verified_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      internal_note: 'should not leak',
    });
    expect(dto).not.toHaveProperty('password_hash');
    expect(dto).not.toHaveProperty('internal_note');
    expect(dto).toEqual({
      id: 'u1',
      email: 'a@b.com',
      fullName: 'Nguyen Van A',
      phone: '0901234567',
      role: 'customer',
      cinemaId: null,
      emailVerifiedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
  });

  it('verifyEmailSchema và resendVerificationSchema kiểm chứng đúng định dạng', () => {
    expect(verifyEmailSchema.parse({ token: '  abc_123  ' }).token).toBe('abc_123');
    expect(verifyEmailSchema.safeParse({ token: '   ' }).success).toBe(false);
    expect(resendVerificationSchema.parse({ email: '  User@Mail.COM ' }).email).toBe('user@mail.com');
    expect(resendVerificationSchema.safeParse({ email: 'invalid-email' }).success).toBe(false);
  });
});
