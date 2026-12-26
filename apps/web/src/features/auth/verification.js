// Gọi API xác thực email (A2). Dùng chung prefix với AuthContext:
// VITE_API_URL=/api thì path là /auth/..., chưa đặt biến thì là /api/auth/...
import { api } from '@/lib/api.js';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const AUTH_PREFIX = BASE_URL.endsWith('/api') ? '/auth' : '/api/auth';

/** @returns {Promise<{ verified: boolean, alreadyVerified: boolean }>} */
export function verifyEmail(token) {
  return api.post(`${AUTH_PREFIX}/verify-email`, { token });
}

/** Luôn trả cùng một thông báo dù email có tồn tại hay không (chống dò tài khoản). */
export function resendVerification(email) {
  return api.post(`${AUTH_PREFIX}/resend-verification`, { email });
}

/** Đọc token từ fragment `#token=...` (không dùng query để token không lọt vào log server). */
export function readTokenFromHash(hash) {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return token?.trim() || null;
}
