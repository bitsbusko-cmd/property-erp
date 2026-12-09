import type { Me } from '@shared/api-types';
import type { Permission } from '@shared/rbac';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, api } from './api';

interface AuthState {
  me: Me | null;
  loading: boolean;
  mfaPending: boolean;
  refresh: () => Promise<void>;
  can: (p: Permission) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaPending, setMfaPending] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.get<Me>('/me'));
      setMfaPending(false);
    } catch (e) {
      setMe(null);
      setMfaPending(e instanceof ApiError && e.code === 'mfa_required');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const can = useCallback((p: Permission) => !!me?.permissions.includes(p), [me]);
  return <Ctx.Provider value={{ me, loading, mfaPending, refresh, can }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth poza AuthProvider');
  return v;
}
