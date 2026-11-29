import type { TipoCalculo, MetodoLucro, ModoDespesa } from './pricing';

export type Dec = string; // valores decimais chegam como string da API

export interface User { id: number; name: string; email: string }
export interface Category { id: number; name: string; type: 'produto' | 'material' | 'ambos' }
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
  id: number; name: string; sku: string; category_id: number | null; category?: Category | null; description?: string | null;
  type: 'montado' | 'revenda'; supplier_id: number | null; photo_url: string | null; pricing_method: MetodoLucro; profit_rate: Dec;
  purchase_cost: Dec; additional_cost: Dec; manual_price: Dec | null; material_cost: Dec; unit_cost: Dec; sale_price: Dec;
  unit_profit: Dec; real_margin: Dec | null; pricing_error: string | null; stock_qty: Dec; stock_min: Dec; notes?: string | null;
  components?: Component[]; expenses?: Expense[]; pricing?: PricingResult | null; components_count?: number;
}

export interface StockMovement {
  id: number; item_type: string; item_id: number; item?: { id: number; name: string; sku?: string } | null; type: string;
  quantity: Dec; unit_cost: Dec; balance_after: Dec; notes: string | null; created_at: string;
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
