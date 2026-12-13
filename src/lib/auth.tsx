import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, setCsrf, setUnauthorizedHandler } from './api';
import type { User } from './types';

interface AuthState {
  user: User | null;
  student: { studentNumber: string; className: string } | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [student, setStudent] = useState<AuthState['student']>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await api.get<{ user: User; student: AuthState['student']; csrfToken: string }>('/auth/me');
      setCsrf(r.csrfToken);
      setUser(r.user);
      setStudent(r.student);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 401) setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { setCsrf(''); setUser(null); setStudent(null); });
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(() => ({
    user, student, loading, refresh,
    login: async (username, password) => {
      const r = await api.post<{ user: User; csrfToken: string }>('/auth/login', { username, password });
      setCsrf(r.csrfToken);
      setUser(r.user);
      await refresh();
      return r.user;
    },
    logout: async () => {
      try { await api.post('/auth/logout'); } finally { setCsrf(''); setUser(null); }
    },
  }), [user, student, loading, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
