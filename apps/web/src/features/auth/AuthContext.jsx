// AuthContext quản lý phiên đăng nhập phía client:
// - Chỉ giữ accessToken trong bộ nhớ (RAM / ref + state), KHÔNG dùng localStorage.
// - Refresh token nằm trong cookie HttpOnly (gửi kèm qua credentials: 'include').
// - Nối với @/lib/api.js qua configureAuth({ getToken, refresh }).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, configureAuth } from '@/lib/api.js';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const AUTH_PREFIX = BASE_URL.endsWith('/api') ? '/auth' : '/api/auth';
const AuthContext = createContext(null);
let inflightRefreshPromise = null;

async function authRequest(path, { method = 'POST', body, token } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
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

/**
 * session = { accessToken, user: { id, fullName, email, role, cinemaId } } | null
 * role: 'customer' | 'staff' | 'manager' | 'admin'
 */
export function AuthProvider({ children }) {
  const [session, setSessionState] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const tokenRef = useRef(null);

  const setSession = useCallback((nextSession) => {
    tokenRef.current = nextSession?.accessToken ?? null;
    setSessionState(nextSession);
  }, []);

  const clearSession = useCallback(() => {
    tokenRef.current = null;
    setSessionState(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!inflightRefreshPromise) {
      inflightRefreshPromise = (async () => {
        try {
          const data = await authRequest(`${AUTH_PREFIX}/refresh`, { method: 'POST' });
          if (!data?.accessToken || !data?.user) {
            clearSession();
            return false;
          }
          setSession({ accessToken: data.accessToken, user: data.user });
          return true;
        } catch {
          clearSession();
          return false;
        } finally {
          inflightRefreshPromise = null;
        }
      })();
    }
    return inflightRefreshPromise;
  }, [clearSession, setSession]);

  const login = useCallback(
    async ({ email, password }) => {
      const data = await authRequest(`${AUTH_PREFIX}/login`, {
        method: 'POST',
        body: { email, password },
      });
      setSession({ accessToken: data.accessToken, user: data.user });
      return data;
    },
    [setSession],
  );

  const register = useCallback(async ({ email, password, fullName, phone }) => {
    return authRequest(`${AUTH_PREFIX}/register`, {
      method: 'POST',
      body: { email, password, fullName, phone },
    });
  }, []);

  const logout = useCallback(async () => {
    try {
      await authRequest(`${AUTH_PREFIX}/logout`, { method: 'POST' });
    } catch {
      // Đăng xuất phía client vẫn phải xóa phiên kể cả khi mạng lỗi
    } finally {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    configureAuth({
      getToken: () => tokenRef.current,
      refresh,
    });
    // Khôi phục phiên khi F5; inflightRefreshPromise chặn gọi trùng trong React StrictMode
    refresh().finally(() => {
      if (active) setIsInitializing(false);
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isInitializing,
      setSession,
      clearSession,
      login,
      register,
      refresh,
      logout,
    }),
    [session, isInitializing, setSession, clearSession, login, register, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth() phải được dùng bên trong <AuthProvider>');
  return ctx;
}
