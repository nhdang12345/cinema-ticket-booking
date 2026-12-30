import { ApiError } from '@/lib/api.js';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const AUTH_PREFIX = BASE_URL.endsWith('/api') ? '/auth' : '/api/auth';
export async function authRequest(path, { method = 'POST', body, token, signal } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    signal,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? 'Đã có lỗi xảy ra', err.details);
  }
  return data;
}
