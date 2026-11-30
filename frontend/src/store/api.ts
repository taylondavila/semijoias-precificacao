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
  categories: StoreCategory[];
}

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
