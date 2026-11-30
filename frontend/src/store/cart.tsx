import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import type { StoreProduct } from './api';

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

interface CartCtx {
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

const CART_KEY = 'lj_cart_v1';
const FAV_KEY = 'lj_favs_v1';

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
  }, []);

  const setQty = useCallback((id: number, qty: number) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, qty: Math.max(1, Math.min(i.max, Math.floor(qty) || 1)) } : i)));
  }, []);
  const remove = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);
  const toggleFavorite = useCallback(
    (id: number) => setFavorites((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id])),
    [],
  );

  const value = useMemo<CartCtx>(() => {
    const subtotal = items.reduce((acc, i) => acc.plus(new Decimal(i.price).times(i.qty)), new Decimal(0));
    return {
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
  }, [items, favorites, lastAdded, add, setQty, remove, clear, toggleFavorite]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCart = () => useContext(Ctx);
