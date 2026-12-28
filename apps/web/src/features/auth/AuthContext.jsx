// AuthContext quản lý phiên đăng nhập phía client:
// - Chỉ giữ accessToken trong bộ nhớ (RAM / ref + state), KHÔNG dùng localStorage.
// - Refresh token nằm trong cookie HttpOnly (gửi kèm qua credentials: 'include').
// - Nối với @/lib/api.js qua configureAuth({ getToken, refresh }).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, configureAuth } from '@/lib/api.js';
import { AUTH_PREFIX, authRequest } from './authRequest.js';

const AuthContext = createContext(null);
let inflightRefreshPromise = null;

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

  const authenticatedRequest = useCallback(async (path, options = {}) => {
    try {
      return await authRequest(path, { ...options, token: tokenRef.current });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;

      options.signal?.throwIfAborted();
      if (!(await refresh())) throw err;
      options.signal?.throwIfAborted();
      return authRequest(path, { ...options, token: tokenRef.current });
    }
  }, [refresh]);

  const getProfile = useCallback(async ({ signal } = {}) => {
    const { user } = await authenticatedRequest(`${AUTH_PREFIX}/me`, {
      method: 'GET',
      signal,
    });
    return user;
  }, [authenticatedRequest]);

  const changePassword = useCallback(async ({ currentPassword, newPassword }) => {
    await authenticatedRequest(`${AUTH_PREFIX}/change-password`, {
      body: { currentPassword, newPassword },
    });
    clearSession();
  }, [authenticatedRequest, clearSession]);

  const resetPassword = useCallback(async ({ token, newPassword }) => {
    await authRequest(`${AUTH_PREFIX}/reset-password`, {
      body: { token, newPassword },
    });
    await inflightRefreshPromise;
    clearSession();
  }, [clearSession]);

  const logout = useCallback(async () => {
    try {
      await authRequest(`${AUTH_PREFIX}/logout`, { method: 'POST' });
    } catch {
      // Đăng xuất phía client vẫn phải xóa phiên kể cả khi mạng lỗi
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    await authenticatedRequest(`${AUTH_PREFIX}/logout-all`, {
      method: 'POST',
    });

    // Chờ refresh đang chạy cập nhật xong để phiên không xuất hiện lại sau khi xóa.
    await inflightRefreshPromise;
    clearSession();
  }, [authenticatedRequest, clearSession]);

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
      getProfile,
      resetPassword,
      changePassword,
      refresh,
      logout,
      logoutAll,
    }),
const value = useMemo(
    () => ({
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isInitializing,
      setSession,
      clearSession,
      login,
      register,
      getProfile,
      resetPassword,
      changePassword,
      refresh,
      logout,
      logoutAll,
    }),
    [session, isInitializing, setSession, clearSession, login, register, getProfile, resetPassword, changePassword, refresh, logout, logoutAll],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth() phải được dùng bên trong <AuthProvider>');
  return ctx;
}
