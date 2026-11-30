import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import Decimal from 'decimal.js';
import { api } from '../lib/api';
import { useExpenses, useSettings } from '../lib/hooks';
import type { Product } from '../lib/types';
import { formatBRL, formatPct, tentarCalcularPreco, type MetodoLucro, type ModoDespesa } from '../lib/pricing';
import { Card, Field, NumInput, PageHeader, Select, Toggle } from '../components/ui';
import PriceSummary from '../components/PriceSummary';
import { DraftNotice } from '../components/DraftNotice';
import { loadDraft, useAutosave } from '../lib/draft';

type Extra = { key: number; name: string; mode: ModoDespesa; value: string };
type CalcState = {
  productId: string; cost: string; additional: string; qty: string; method: MetodoLucro | null; rate: string | null;
  selected: number[]; extras: Extra[]; manual: boolean; manualPrice: string;
};
const BLANK: CalcState = { productId: '', cost: '', additional: '', qty: '1', method: null, rate: null, selected: [], extras: [], manual: false, manualPrice: '' };
const DRAFT_KEY = 'calculadora';

export default function CalculatorPage() {
  const { data: settings } = useSettings();
  const { data: expenses } = useExpenses();
  const { data: products } = useQuery({ queryKey: ['products'], queryFn: () => api.get<Product[]>('/products') });
  // Salvamento automático: a simulação fica guardada no navegador e volta se a página atualizar.
  const [draft] = useState(() => loadDraft<Partial<CalcState>>(DRAFT_KEY));
  const init: CalcState = { ...BLANK, ...(draft?.data ?? {}) };
  const [restoredAt, setRestoredAt] = useState<number | null>(draft?.savedAt ?? null);
  const [productId, setProductId] = useState(init.productId);
  const [cost, setCost] = useState(init.cost);
  const [additional, setAdditional] = useState(init.additional);
  const [qty, setQty] = useState(init.qty);
  const [method, setMethod] = useState<MetodoLucro | null>(init.method);
  const [rate, setRate] = useState<string | null>(init.rate);
  const [selected, setSelected] = useState<number[]>(init.selected);
  const [extras, setExtras] = useState<Extra[]>(init.extras);
  const [manual, setManual] = useState(init.manual);
  const [manualPrice, setManualPrice] = useState(init.manualPrice);
  const state = useMemo<CalcState>(() => ({ productId, cost, additional, qty, method, rate, selected, extras, manual, manualPrice }),
    [productId, cost, additional, qty, method, rate, selected, extras, manual, manualPrice]);
  const autosave = useAutosave(DRAFT_KEY, state, BLANK);
  const reset = () => {
    autosave.clear(); setRestoredAt(null);
    setProductId(BLANK.productId); setCost(BLANK.cost); setAdditional(BLANK.additional); setQty(BLANK.qty); setMethod(BLANK.method);
    setRate(BLANK.rate); setSelected(BLANK.selected); setExtras(BLANK.extras); setManual(BLANK.manual); setManualPrice(BLANK.manualPrice);
  };

  const m = method ?? settings?.default_method ?? 'markup';
  const r = rate ?? settings?.default_rate ?? '100';

  const pickProduct = async (id: string) => {
    setProductId(id);
    if (!id) return;
    const p = await api.get<Product>(`/products/${id}`);
    setCost(new Decimal(p.material_cost).toDecimalPlaces(4).toString());
    setAdditional(p.additional_cost !== '0.0000' ? p.additional_cost : '');
    setMethod(p.pricing_method);
    setRate(p.profit_rate);
    setSelected((p.expenses ?? []).map((e) => e.id));
    setManual(false);
  };

  const result = useMemo(() => {
    const desp = [
      ...(expenses ?? []).filter((e) => selected.includes(e.id)).map((e) => ({ modo: e.mode, valor: e.value })),
      ...extras.filter((x) => x.value).map((x) => ({ modo: x.mode, valor: x.value })),
    ];
    return tentarCalcularPreco({
      custo: cost || 0, custoAdicional: additional || 0, despesas: desp, metodo: m, taxa: r || 0,
      quantidade: qty || 0, precoManual: manual && manualPrice !== '' ? manualPrice : null,
    });
  }, [expenses, selected, extras, cost, additional, m, r, qty, manual, manualPrice]);

  // Equivalência markup ↔ margem (sem despesas), para não confundir os dois conceitos
  const equiv = useMemo(() => {
    const t = new Decimal(r || 0);
    if (m === 'markup') return `Markup de ${formatPct(t)} equivale a margem de ${formatPct(t.div(t.add(100)).mul(100))}`;
    if (t.gte(100)) return 'Margem precisa ser menor que 100%';
    return `Margem de ${formatPct(t)} equivale a markup de ${formatPct(t.div(new Decimal(100).sub(t)).mul(100))}`;
  }, [m, r]);

  return (
    <>
      <PageHeader title="Calculadora de precificação" subtitle="Simule preços. Os resultados atualizam automaticamente." />
      <DraftNotice restoredAt={restoredAt} savedAt={null} onDiscard={reset} restoredText="Recuperamos a sua última simulação." discardLabel="Limpar simulação" className="mb-4" />
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <div className="min-w-0 space-y-4">
          <Card title="Custos">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Produto (opcional)" className="sm:col-span-2" hint="Preenche o custo, o método e as despesas do produto">
                <Select value={productId} onChange={(e) => pickProduct(e.target.value)}>
                  <option value="">Simulação livre</option>
                  {products?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </Select>
              </Field>
              <Field label="Custo dos materiais (por unidade)"><NumInput prefix="R$" value={cost} onChange={setCost} /></Field>
              <Field label="Custo adicional (por unidade)"><NumInput prefix="R$" value={additional} onChange={setAdditional} /></Field>
              <Field label="Quantidade produzida"><NumInput suffix="un" value={qty} onChange={setQty} /></Field>
            </div>
          </Card>

          <Card title="Lucro">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                {(['markup', 'margem'] as MetodoLucro[]).map((x) => (
                  <button key={x} type="button" onClick={() => setMethod(x)} className={`rounded-xl border px-3 py-2 text-left text-sm transition ${m === x ? 'border-gold-400 bg-gold-300/15 text-gold-700' : 'border-sand-200 bg-white'}`}>
                    <div className="font-medium">{x === 'markup' ? 'Markup' : 'Margem de lucro'}</div>
                    <div className="text-xs text-muted">{x === 'markup' ? 'Preço = custo × (1 + markup)' : 'Preço = custo ÷ (1 − margem)'}</div>
                  </button>
                ))}
              </div>
              <Field label={m === 'markup' ? 'Markup (sobre o custo)' : 'Margem (sobre o preço de venda)'} hint={equiv}>
                <NumInput suffix="%" value={r} onChange={(v) => setRate(v)} />
              </Field>
              <div className="self-center">
                <Toggle checked={manual} onChange={setManual} label="Definir preço manualmente" />
                {manual && <div className="mt-2"><NumInput prefix="R$" value={manualPrice} onChange={setManualPrice} /></div>}
              </div>
            </div>
          </Card>

          <Card title="Despesas" actions={<button className="btn-outline" onClick={() => setExtras([...extras, { key: Date.now(), name: '', mode: 'percentual_venda', value: '' }])}><Plus size={16} /> Avulsa</button>}>
            <p className="mb-2 text-xs text-muted">Despesas em % sobre a venda (cartão, marketplace, impostos) entram no divisor da fórmula, e não somadas ao custo. Assim o lucro desejado é preservado depois das taxas.</p>
            <div className="space-y-1">
              {expenses?.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-sand-50">
                  <span className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-gold-500" checked={selected.includes(e.id)}
                    onChange={(ev) => setSelected(ev.target.checked ? [...selected, e.id] : selected.filter((x) => x !== e.id))} />{e.name}</span>
                  <span className="text-muted tabular-nums">{e.mode === 'fixo' ? `${formatBRL(e.value)}/un` : `${formatPct(e.value, 2)} da venda`}</span>
                </label>
              ))}
              {extras.map((x) => (
                <div key={x.key} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[1fr_150px_120px_40px]">
                  <input className="input" placeholder="Nome" value={x.name} onChange={(e) => setExtras(extras.map((y) => (y.key === x.key ? { ...y, name: e.target.value } : y)))} />
                  <Select value={x.mode} onChange={(e) => setExtras(extras.map((y) => (y.key === x.key ? { ...y, mode: e.target.value as ModoDespesa } : y)))}>
                    <option value="percentual_venda">% sobre venda</option><option value="fixo">R$ fixo/un</option>
                  </Select>
                  <NumInput value={x.value} onChange={(v) => setExtras(extras.map((y) => (y.key === x.key ? { ...y, value: v } : y)))} suffix={x.mode === 'fixo' ? 'R$' : '%'} />
                  <button className="btn-danger p-2" onClick={() => setExtras(extras.filter((y) => y.key !== x.key))}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <Card title="Resultado">
            {result.ok ? <PriceSummary r={result.r} showTotals /> : <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{result.erro}</p>}
            {autosave.savedAt && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <DraftNotice restoredAt={null} savedAt={autosave.savedAt} onDiscard={reset} />
                <button type="button" className="text-xs font-medium text-bad hover:underline" onClick={reset}>Limpar simulação</button>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
