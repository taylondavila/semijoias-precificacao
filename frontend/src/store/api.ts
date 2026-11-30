import { useQuery } from '@tanstack/react-query';
import { api, qs } from '../lib/api';

export type Dec = string;

export interface StoreCategory { name: string; slug: string }
export interface StoreConfig {
  store_name: string;
  logo_url: string | null;
  promo_messages: string[];
  hero: { title: string; highlight: string; subtitle: string; button_label: string; button_link: string };
  whatsapp: string | null;
  whatsapp_message: string;
  free_shipping_min: Dec | null;
  max_installments: number;
  delivery_estimate: string;
  dispatch_time: string;
  warranty: string;
  contact_email: string | null;
  instagram: string | null;
  pix_discount_pct: string;
  gift_wrap_price: Dec | null;
  payment_methods: PaymentMethod[];
  online_payment: boolean;
  emails: boolean;
  categories: StoreCategory[];
  seo?: { title: string | null; description: string | null };
  analytics?: { ga4: string | null; meta_pixel: string | null };
}

export type PaymentMethod = 'pix' | 'cartao' | 'boleto';

export interface StoreProduct {
  id: number;
  slug: string;
  name: string;
  sku: string;
  category: StoreCategory | null;
  image: string | null;
  price: Dec;
  original_price: Dec | null;
  discount_pct: number | null;
  installments: { count: number; value: Dec };
  available: boolean;
  preorder: boolean;
  max_quantity: number;
  low_stock: boolean;
  featured: boolean;
  is_new: boolean;
}

export interface StoreProductDetail extends StoreProduct {
  description: string | null;
  material_finish: string | null;
  dimensions: string | null;
  weight_grams: Dec | null;
  warranty: string;
  delivery_estimate: string;
  seo_title: string;
  seo_description: string;
  images: { url: string; alt: string }[];
  related: StoreProduct[];
}

export interface CatalogPage {
  data: StoreProduct[];
  total: number;
  current_page: number;
  last_page: number;
  per_page: number;
  category: StoreCategory | null;
  facets: { categories: (StoreCategory & { count: number })[]; total: number };
}

export interface HomeSections {
  featured: StoreProduct[];
  best_sellers: StoreProduct[];
  new_arrivals: StoreProduct[];
  promotions: StoreProduct[];
  banners?: StoreBanner[];
}

export interface StoreBanner {
  id: number; title: string | null; highlight: string | null; subtitle: string | null;
  button_label: string | null; link: string | null; image: string; mobile_image: string | null;
}

export interface ShippingQuote {
  cep: string;
  options: { id: string; name: string; days: string | null; price: Dec; free: boolean }[];
  free_shipping_min: Dec | null;
  remaining_for_free: Dec | null;
}

export type CatalogFilters = {
  q?: string;
  categoria?: string;
  preco_min?: string;
  preco_max?: string;
  desconto_min?: string;
  disponivel?: string;
  promocao?: string;
  novidades?: string;
  ordem?: string;
  page?: string;
  ids?: string;
};

export const useStoreConfig = () =>
  useQuery({ queryKey: ['store', 'config'], queryFn: () => api.get<StoreConfig>('/store/config'), staleTime: 5 * 60_000 });

export const useStoreHome = () => useQuery({ queryKey: ['store', 'home'], queryFn: () => api.get<HomeSections>('/store/home') });

export const useCatalog = (f: CatalogFilters) =>
  useQuery({
    queryKey: ['store', 'products', f],
    queryFn: () => api.get<CatalogPage>(`/store/products${qs(f)}`),
    placeholderData: (prev) => prev,
  });

export const useStoreProduct = (slug: string) =>
  useQuery({ queryKey: ['store', 'product', slug], queryFn: () => api.get<StoreProductDetail>(`/store/products/${encodeURIComponent(slug)}`) });

export const quoteShipping = (cep: string, subtotal: string) => api.post<ShippingQuote>('/store/shipping', { cep, subtotal });

// ---------- Carrinho e checkout ----------
export interface ShippingOption { id: string; name: string; days: string | null; price: Dec; free: boolean }
export interface CartLine {
  id: number; slug: string; name: string; sku: string; image: string | null; unit_price: Dec; original_price: Dec | null;
  quantity: number; max_quantity: number; preorder: boolean; total: Dec;
}
export interface CartQuote {
  items: CartLine[];
  issues: { id: number; message: string }[];
  count: number;
  subtotal: Dec;
  coupon: { code: string; valid: boolean; message?: string; label?: string; discount: Dec } | null;
  discount: Dec;
  gift_wrap: { offered: boolean; price: Dec | null; selected: boolean };
  shipping: { cep: string | null; options: ShippingOption[]; selected: ShippingOption | null; free_shipping_min: Dec | null; remaining_for_free: Dec | null };
  payment: { methods: PaymentMethod[]; method: PaymentMethod | null; pix_discount_pct: string; discount: Dec; max_installments: number };
  total: Dec;
  installments: { count: number; value: Dec };
}
export interface CartRequest {
  items: { id: number; quantity: number }[];
  coupon?: string | null; cep?: string | null; shipping_id?: string | null; gift_wrap?: boolean; payment_method?: PaymentMethod | null;
}
export interface PublicOrder {
  number: string; status: string; status_label: string; created_at: string; expires_at: string | null;
  customer: { name: string; email: string; cpf: string };
  address: { cep: string; street: string; number: string; complement: string | null; district: string; city: string; state: string };
  items: { name: string; sku: string; image: string | null; quantity: number; unit_price: Dec; total: Dec; preorder: boolean }[];
  subtotal: Dec; discount: Dec; coupon_code: string | null; shipping_method: string; shipping_days: string | null; shipping_price: Dec;
  gift_wrap: boolean; gift_wrap_price: Dec; payment_method: PaymentMethod; payment_label: string; payment_discount: Dec;
  installments: number; total: Dec; tracking_code: string | null; payment_instructions: string | null;
  payment: {
    provider: string; status: string | null; approved: boolean; rejected: boolean;
    pix_qr_code?: string; pix_qr_code_base64?: string; ticket_url?: string; boleto_url?: string; boleto_line?: string;
    checkout_url?: string; expires_at?: string; error?: string;
  } | null;
}

export const quoteCart = (body: CartRequest) => api.post<CartQuote>('/store/cart', body);
export const placeOrder = (body: Record<string, unknown>) => api.post<{ number: string; token: string; order: PublicOrder }>('/store/orders', body);
export const useOrder = (number: string, token: string, opts: { paymentId?: string | null; poll?: boolean } = {}) =>
  useQuery({
    queryKey: ['store', 'order', number, token],
    queryFn: ({ meta }) => api.get<PublicOrder>(`/store/orders/${encodeURIComponent(number)}${qs({ token, payment_id: opts.paymentId, sync: meta?.sync ? 1 : undefined })}`),
    enabled: !!token,
    meta: { sync: opts.poll },
    refetchInterval: (q) => (opts.poll && q.state.data?.status === 'aguardando_pagamento' && q.state.data.payment && !q.state.data.payment.error ? 6000 : false),
  });
export const retryPayment = (number: string, token: string) => api.post<PublicOrder>(`/store/orders/${encodeURIComponent(number)}/pay`, { token });
export const lookupOrder = (number: string, email: string) => api.post<PublicOrder>('/store/orders/lookup', { number, email });
