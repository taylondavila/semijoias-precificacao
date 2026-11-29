import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, password_confirmation: string) => Promise<void>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.set(null);
      setUser(null);
    });
    if (tokenStore.get()) {
      api.get<User>('/me').then(setUser).catch(() => tokenStore.set(null)).finally(() => setLoading(false));
    }
  }, []);

  const handle = (r: { token: string; user: User }) => {
    tokenStore.set(r.token);
    setUser(r.user);
  };

  return (
    <Ctx.Provider
      value={{
        user,
        loading,
        login: async (email, password) => handle(await api.post('/login', { email, password, device_name: 'web' })),
        register: async (name, email, password, password_confirmation) =>
          handle(await api.post('/register', { name, email, password, password_confirmation, device_name: 'web' })),
        logout: async () => {
          await api.post('/logout').catch(() => {});
          tokenStore.set(null);
          setUser(null);
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
export const useAuth = () => useContext(Ctx);
