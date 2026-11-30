import { trackAddToCart } from './analytics';
import { skey } from './base';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import { useQuery } from '@tanstack/react-query';
import { quoteCart } from './api';
import type { CartLine, PaymentMethod, StoreProduct } from './api';

/** Item guardado no navegador. O preço é revalidado no servidor no checkout. */
export interface CartItem {
  id: number;
  slug: string;
  name: string;
  sku: string;
  image: string | null;
  price: string;
  original_price: string | null;
  max: number;
  qty: number;
}

/** Escolhas do carrinho/checkout que valem entre as telas (sem dados pessoais). */
export interface CartPrefs {
  coupon: string | null;
  cep: string | null;
  shipping_id: string | null;
  gift_wrap: boolean;
  payment_method: PaymentMethod | null;
  installments: number;
}
const PREFS_DEFAULT: CartPrefs = { coupon: null, cep: null, shipping_id: null, gift_wrap: false, payment_method: null, installments: 1 };

interface CartCtx {
  prefs: CartPrefs;
  setPrefs: (patch: Partial<CartPrefs>) => void;
  /** Aplica preços, limites e remoções devolvidos pelo servidor. */
  applyQuote: (lines: CartLine[]) => void;
  items: CartItem[];
  count: number;
  subtotal: Decimal;
  add: (p: StoreProduct, qty?: number) => void;
  setQty: (id: number, qty: number) => void;
  remove: (id: number) => void;
  clear: () => void;
  favorites: number[];
  isFavorite: (id: number) => boolean;
  toggleFavorite: (id: number) => void;
  lastAdded: CartItem | null;
  dismissAdded: () => void;
}

const CART_KEY = skey('lj_cart_v1');
const FAV_KEY = skey('lj_favs_v1');
const PREFS_KEY = skey('lj_prefs_v1');

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* navegação privada: segue sem persistir */
  }
}

const Ctx = createContext<CartCtx>(null!);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => load<CartItem[]>(CART_KEY, []).filter((i) => i && i.id && i.qty > 0));
  const [favorites, setFavorites] = useState<number[]>(() => load<number[]>(FAV_KEY, []));
  const [lastAdded, setLastAdded] = useState<CartItem | null>(null);
  const [prefs, setPrefsState] = useState<CartPrefs>(() => ({ ...PREFS_DEFAULT, ...load<Partial<CartPrefs>>(PREFS_KEY, {}) }));
  useEffect(() => {
    save(PREFS_KEY, prefs);
  }, [prefs]);
  const setPrefs = useCallback((patch: Partial<CartPrefs>) => setPrefsState((p) => ({ ...p, ...patch })), []);
  const applyQuote = useCallback((lines: CartLine[]) => {
    setItems((prev) => {
      const byId = new Map(lines.map((l) => [l.id, l]));
      let changed = false;
      const next: CartItem[] = [];
      for (const i of prev) {
        const l = byId.get(i.id);
        if (!l) {
          changed = true;
          continue;
        }
        const upd = { ...i, name: l.name, sku: l.sku, slug: l.slug, image: l.image ?? i.image, price: l.unit_price, original_price: l.original_price, max: l.max_quantity, qty: Math.min(i.qty, l.quantity) };
        if (upd.price !== i.price || upd.original_price !== i.original_price || upd.max !== i.max || upd.qty !== i.qty || upd.name !== i.name || upd.sku !== i.sku) changed = true;
        next.push(upd);
      }
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    save(CART_KEY, items);
  }, [items]);
  useEffect(() => {
    save(FAV_KEY, favorites);
  }, [favorites]);

  // Mantém carrinho e favoritos sincronizados entre abas.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) setItems(load(CART_KEY, []));
      if (e.key === FAV_KEY) setFavorites(load(FAV_KEY, []));
      if (e.key === PREFS_KEY) setPrefsState({ ...PREFS_DEFAULT, ...load<Partial<CartPrefs>>(PREFS_KEY, {}) });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const add = useCallback((p: StoreProduct, qty = 1) => {
    if (!p.available) return;
    let added: CartItem | null = null;
    setItems((prev) => {
      const existing = prev.find((i) => i.id === p.id);
      const max = Math.max(1, p.max_quantity);
      if (existing) {
        added = { ...existing, price: p.price, original_price: p.original_price, max, qty: Math.min(max, existing.qty + qty) };
        return prev.map((i) => (i.id === p.id ? added! : i));
      }
      added = {
        id: p.id, slug: p.slug, name: p.name, sku: p.sku, image: p.image, price: p.price, original_price: p.original_price, max,
        qty: Math.min(max, qty),
      };
      return [...prev, added];
    });
    setTimeout(() => setLastAdded(added), 0);
    trackAddToCart({ item_id: p.sku, item_name: p.name, price: Number(p.price), quantity: qty, item_category: p.category?.name });
  }, []);

  const setQty = useCallback((id: number, qty: number) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, qty: Math.max(1, Math.min(i.max, Math.floor(qty) || 1)) } : i)));
  }, []);
  const remove = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => {
    setItems([]);
    setPrefsState((p) => ({ ...p, coupon: null, gift_wrap: false }));
  }, []);
  const toggleFavorite = useCallback(
    (id: number) => setFavorites((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id])),
    [],
  );

  const value = useMemo<CartCtx>(() => {
    const subtotal = items.reduce((acc, i) => acc.plus(new Decimal(i.price).times(i.qty)), new Decimal(0));
    return {
      prefs,
      setPrefs,
      applyQuote,
      items,
      count: items.reduce((n, i) => n + i.qty, 0),
      subtotal,
      add,
      setQty,
      remove,
      clear,
      favorites,
      isFavorite: (id) => favorites.includes(id),
      toggleFavorite,
      lastAdded,
      dismissAdded: () => setLastAdded(null),
    };
  }, [items, favorites, lastAdded, add, setQty, remove, clear, toggleFavorite, prefs, setPrefs, applyQuote]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCart = () => useContext(Ctx);

/** Cotação do carrinho no servidor (preço, estoque, cupom, frete e pagamento). */
export function useCartQuote(extra?: { payment_method?: PaymentMethod | null }) {
  const { items, prefs, applyQuote } = useCart();
  const body = {
    items: items.map((i) => ({ id: i.id, quantity: i.qty })),
    coupon: prefs.coupon, cep: prefs.cep, shipping_id: prefs.shipping_id, gift_wrap: prefs.gift_wrap,
    payment_method: extra && 'payment_method' in extra ? extra.payment_method : null,
  };
  const q = useQuery({
    queryKey: ['store', 'cart', body],
    queryFn: () => quoteCart(body),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });
  useEffect(() => {
    if (q.data && !q.isPlaceholderData) applyQuote(q.data.items);
  }, [q.data, q.isPlaceholderData, applyQuote]);
  return q;
}
