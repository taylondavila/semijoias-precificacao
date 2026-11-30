import { skey, storeSlug } from '../store/base';
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const TOKEN_KEY = 'sj_token';

/** "Lembrar meu acesso" guarda o token no localStorage; sem marcar, ele dura só até fechar o navegador. */
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY),
  set: (t: string | null, remember = true) => {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
  },
};

export class ApiError extends Error {
  status: number;
  errors: Record<string, string[]>;
  constructor(status: number, message: string, errors: Record<string, string[]> = {}) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
  first(field: string) {
    return this.errors[field]?.[0];
  }
}

/** Token da cliente da loja (separado do login do painel e de loja para loja). */
const CUSTOMER_KEY = 'lj_cliente_token';
export const customerTokenStore = {
  get: () => {
    try {
      return localStorage.getItem(skey(CUSTOMER_KEY));
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(skey(CUSTOMER_KEY), t);
      else localStorage.removeItem(skey(CUSTOMER_KEY));
    } catch {
      /* navegador sem armazenamento */
    }
  },
};

let onUnauthorized: () => void = () => {};
let onCustomerUnauthorized: () => void = () => {};
export const setCustomerUnauthorizedHandler = (fn: () => void) => (onCustomerUnauthorized = fn);
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  // Rotas da loja usam só o token da cliente; o token do painel nunca vai para elas.
  const isStore = path.startsWith('/store/');
  const token = isStore ? customerTokenStore.get() : tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (isStore && storeSlug()) headers['X-Loja'] = storeSlug();
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) (isStore ? onCustomerUnauthorized : onUnauthorized)();
    throw new ApiError(res.status, data.message ?? 'Erro inesperado. Tente novamente.', data.errors ?? {});
  }
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b),
  put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b),
  del: <T>(p: string) => request<T>('DELETE', p),
  upload: <T>(p: string, field: string, file: File) => {
    const fd = new FormData();
    fd.append(field, file);
    return request<T>('POST', p, fd);
  },
  async download(path: string, filename: string) {
    const res = await fetch(`${BASE}/api${path}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new ApiError(res.status, 'Falha ao exportar.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
  },
};

export const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  });
  const str = s.toString();
  return str ? `?${str}` : '';
};
