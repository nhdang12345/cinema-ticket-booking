// KHUNG TỐI THIỂU để layout biết người dùng là ai.
// TV1 sẽ hoàn thiện file này (đăng nhập, refresh token, đăng xuất gọi API...).
// Hãy thống nhất với TV1 trước khi merge: giữ nguyên tên useAuth() và các trường user, isAuthenticated.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { configureAuth } from '@/lib/api.js';

const AuthContext = createContext(null);

/**
 * session = { accessToken, user: { id, fullName, email, role, cinemaId } } | null
 * role: 'customer' | 'staff' | 'manager' | 'admin'
 */
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const tokenRef = useRef(null);
  tokenRef.current = session?.accessToken ?? null;

  useEffect(() => {
    configureAuth({ getToken: () => tokenRef.current });
  }, []);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      setSession,
      clearSession: () => setSession(null),
    }),
    [session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth() phải được dùng bên trong <AuthProvider>');
  return ctx;
}