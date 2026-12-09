import type { TipoCalculo, MetodoLucro, ModoDespesa } from './pricing';

export type Dec = string; // valores decimais chegam como string da API

export interface User { id: number; name: string; email: string }
export interface Category { id: number; name: string; type: 'produto' | 'material' | 'ambos'; slug?: string; store_visible?: boolean; store_position?: number }
export interface Unit { id: number; name: string; abbreviation: string }
export interface Supplier { id: number; name: string; contact?: string | null; phone?: string | null; email?: string | null; notes?: string | null }
export interface Expense { id: number; name: string; type: string; mode: ModoDespesa; value: Dec; is_default: boolean }
export interface Settings {
  store_name: string; logo_url: string | null; currency: string; default_rate: Dec; default_method: MetodoLucro;
  default_expense_pct: Dec; expected_margin: Dec;
}

export interface Material {
  id: number; name: string; sku: string; category_id: number | null; category?: Category | null; description?: string | null;
  calc_type: TipoCalculo; unit_id: number | null; unit?: Unit | null; quantity_purchased: Dec; purchase_cost: Dec;
  cost_per_meter: Dec | null; pack_quantity: Dec | null; pack_cost: Dec | null; unit_cost_input: Dec | null;
  unit_cost: Dec; average_cost: Dec; stock_qty: Dec; stock_min: Dec; supplier_id: number | null; supplier?: Supplier | null;
  notes?: string | null; photo_url: string | null; consumption_unit: string; stock_value: Dec; low_stock: boolean;
}

export interface Component { id?: number; material_id: number; quantity: Dec; cost?: Dec; material?: Material }

export interface PricingResult {
  material_cost: Dec; additional_cost: Dec; fixed_expenses: Dec; pct_expenses: Dec; unit_cost: Dec; quantity: Dec; total_cost: Dec;
  calculated_price: Dec | null; manual: boolean; unit_price: Dec; total_price: Dec; pct_expenses_value: Dec; unit_profit: Dec;
  total_profit: Dec; real_margin: Dec | null; real_markup: Dec | null;
}

export interface Product {
  store_visibility?: StoreVisibility;
  id: number; name: string; sku: string; category_id: number | null; category?: Category | null; description?: string | null;
  type: 'montado' | 'revenda'; supplier_id: number | null; photo_url: string | null; pricing_method: MetodoLucro; profit_rate: Dec;
  purchase_cost: Dec; additional_cost: Dec; manual_price: Dec | null; material_cost: Dec; unit_cost: Dec; sale_price: Dec;
  unit_profit: Dec; real_margin: Dec | null; pricing_error: string | null; stock_qty: Dec; stock_min: Dec; stock_unit: string; notes?: string | null;
  components?: Component[]; expenses?: Expense[]; pricing?: PricingResult | null; components_count?: number;
  // Loja virtual
  slug?: string | null; store_active?: boolean; featured?: boolean; allow_preorder?: boolean; promo_price?: Dec | null;
  promo_starts_at?: string | null; promo_ends_at?: string | null; material_finish?: string | null; dimensions?: string | null;
  weight_grams?: Dec | number | null; warranty?: string | null; seo_title?: string | null; seo_description?: string | null;
  images?: ProductImage[];
}

export interface ProductImage { id: number; url: string; alt: string | null; position: number }

export interface ShippingOption { name: string; price: Dec; days: string | null }
export interface StoreConfigAdmin {
  promo_messages: string[];
  hero: { title: string | null; highlight: string | null; subtitle: string | null; button_label: string | null; button_link: string | null };
  whatsapp: string | null; whatsapp_message: string | null; free_shipping_min: Dec | null; max_installments: number; min_installment: Dec | null;
  delivery_estimate: string | null; dispatch_time: string | null; shipping_options: ShippingOption[]; warranty: string | null;
  contact_email: string | null; instagram: string | null;
  gift_wrap_price: Dec | null; pix_discount_pct: Dec | null; payment_methods: ('pix' | 'cartao' | 'boleto')[]; order_prefix: string | null;
  order_expiry_hours: number | null; payment_instructions: string | null;
  emails_enabled: boolean; order_notify_email: string | null;
    seo_title: string | null; seo_description: string | null; google_site_verification: string | null; ga4_id: string | null; meta_pixel_id: string | null;
}
export interface Coupon {
  id: number; code: string; type: 'percentual' | 'fixo'; value: Dec; min_subtotal: Dec | null; starts_at: string | null; ends_at: string | null;
  max_uses: number | null; used_count: number; active: boolean;
}
export interface StoreSettingsAdmin { store_enabled: boolean; config: StoreConfigAdmin; payments?: { mercadopago: boolean; webhook_signature: boolean; webhook_url: string };
  emails?: { configured: boolean; from: string | null };
  store_slug?: string; store_url?: string; domain?: StoreDomain; warning?: string;
}
/** Domínio próprio da loja (www.lojadela.com.br). Só vira o endereço oficial depois de verificado. */
export interface StoreDomain { host: string | null; verified: boolean; mode?: 'cloudflare' | 'manual'; verified_at: string | null; cname_target: string | null; ip: string | null }

/** Link para a loja: o domínio próprio quando verificado; senão, o caminho /loja/{slug} neste mesmo site. */
export const storeLink = (s: StoreSettingsAdmin | undefined, path = '') =>
  !s?.store_url ? `/loja/${s?.store_slug ?? ''}${path}` : s.domain?.verified ? `${s.store_url}${path}` : `${new URL(s.store_url).pathname}${path}`;

/** Por que o produto aparece (ou não) na loja pública. */
export interface StoreVisibility { visible: boolean; issues: string[]; notes: string[] }

export interface StockMovement {
  id: number; item_type: string; item_id: number; item?: { id: number; name: string; sku?: string; photo_url?: string | null } | null; type: string;
  quantity: Dec; unit_cost: Dec; balance_after: Dec; notes: string | null; created_at: string;
  /** Unidade do item (produto: UN, KG...; material: un, cm...). */ unit?: string | null; responsible?: string | null;
}

export interface Paginated<T> { data: T[]; total: number; current_page: number; last_page: number }

export interface PriceHistory { id: number; old_cost: Dec | null; new_cost: Dec | null; old_price: Dec | null; new_price: Dec | null; reason: string | null; created_at: string }

export const EXPENSE_TYPES: Record<string, string> = {
  embalagem: 'Embalagem', mao_de_obra: 'Mão de obra', taxa_cartao: 'Taxa de cartão', taxa_marketplace: 'Taxa de marketplace',
  impostos: 'Impostos', frete_compra: 'Frete de compra', perdas: 'Perdas de material', outra: 'Outra',
};
export const CALC_TYPES: Record<TipoCalculo, string> = { metro: 'Por metro', pacote: 'Por pacote', unidade: 'Por unidade', personalizado: 'Personalizado' };
export const METHODS: Record<MetodoLucro, string> = { markup: 'Markup (lucro sobre o custo)', margem: 'Margem (lucro sobre o preço de venda)' };
export const MOVEMENT_TYPES: Record<string, string> = { entrada: 'Entrada', saida: 'Saída', producao: 'Produção', perda: 'Perda', ajuste: 'Ajuste' };

export interface AdminBanner {
  id: number; title: string | null; highlight: string | null; subtitle: string | null; button_label: string | null; link: string | null;
  position: number; active: boolean; starts_at: string | null; ends_at: string | null; image_url: string; mobile_image_url: string | null;
}
