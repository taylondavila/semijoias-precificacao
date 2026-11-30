import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, customerTokenStore, setCustomerUnauthorizedHandler } from '../lib/api';
import type { Dec, PublicOrder } from './api';

export interface CustomerAddress {
  id: number; label: string | null; recipient: string | null; cep: string; street: string; number: string;
  complement: string | null; district: string; city: string; state: string; is_default: boolean;
}
export interface CustomerProfile {
  name: string; email: string; cpf: string | null; phone: string | null; birth_date: string | null;
  marketing_opt_in: boolean; created_at: string; addresses: CustomerAddress[]; orders_count: number;
}
export interface CustomerOrderRow {
  number: string; token: string; created_at: string; status: string; status_label: string; total: Dec;
  payment_label: string; tracking_code: string | null; items_count: number; images: string[]; items: string[];
}
export interface CustomerOrdersPage { data: CustomerOrderRow[]; current_page: number; last_page: number; total: number }
export type AddressInput = Omit<CustomerAddress, 'id' | 'is_default'> & { is_default?: boolean };

interface AuthResult { token: string; customer: CustomerProfile }

interface CustomerCtx {
  customer: CustomerProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<CustomerProfile>;
  register: (body: Record<string, unknown>) => Promise<CustomerProfile>;
  logout: () => Promise<void>;
  setProfile: (p: CustomerProfile) => void;
}

const Ctx = createContext<CustomerCtx | null>(null);
const KEY = ['store', 'account'];

/** Sessão da cliente na loja. O token fica neste navegador e vale 30 dias. */
export function CustomerProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [token, setToken] = useState(customerTokenStore.get);
  const drop = useCallback(() => {
    customerTokenStore.set(null);
    setToken(null);
    qc.removeQueries({ queryKey: KEY });
  }, [qc]);
  useEffect(() => {
    setCustomerUnauthorizedHandler(() => {
      if (customerTokenStore.get()) drop();
    });
    return () => {
      setCustomerUnauthorizedHandler(() => {});
    };
  }, [drop]);

  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<CustomerProfile>('/store/account'),
    enabled: !!token,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const start = useCallback((r: AuthResult) => {
    customerTokenStore.set(r.token);
    setToken(r.token);
    qc.setQueryData(KEY, r.customer);
    return r.customer;
  }, [qc]);

  const value = useMemo<CustomerCtx>(() => ({
    customer: token ? data ?? null : null,
    loading: !!token && isLoading,
    login: async (email, password) => start(await api.post<AuthResult>('/store/account/login', { email, password })),
    register: async (body) => start(await api.post<AuthResult>('/store/account/register', body)),
    logout: async () => {
      try {
        await api.post('/store/account/logout');
      } finally {
        drop();
        qc.removeQueries({ queryKey: ['store', 'account-orders'] });
      }
    },
    setProfile: (p) => qc.setQueryData(KEY, p),
  }), [token, data, isLoading, start, drop, qc]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCustomer() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCustomer fora do CustomerProvider');
  return c;
}

export const accountApi = {
  update: (body: Record<string, unknown>) => api.put<CustomerProfile>('/store/account', body),
  password: (body: Record<string, unknown>) => api.put<void>('/store/account/password', body),
  destroy: (password: string) => api.post<void>('/store/account/delete', { password }),
  addAddress: (body: AddressInput) => api.post<CustomerProfile>('/store/account/addresses', body),
  updateAddress: (id: number, body: AddressInput) => api.put<CustomerProfile>(`/store/account/addresses/${id}`, body),
  removeAddress: (id: number) => api.del<CustomerProfile>(`/store/account/addresses/${id}`),
};

export const useCustomerOrders = (page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['store', 'account-orders', page],
    queryFn: () => api.get<CustomerOrdersPage>(`/store/account/orders?page=${page}`),
    enabled,
    placeholderData: (p) => p,
  });

export const useCustomerOrder = (number: string, enabled: boolean) =>
  useQuery({
    queryKey: ['store', 'account-order', number],
    queryFn: () => api.get<PublicOrder & { token: string }>(`/store/account/orders/${encodeURIComponent(number)}`),
    enabled,
  });
