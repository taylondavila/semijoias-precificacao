import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Factory, History, Gem, Pencil, Tag, Barcode, Layers, Coins, Receipt, Target, CircleHelp, TrendingUp, Percent, BarChart3, Check } from 'lucide-react';
import Decimal from 'decimal.js';
import { api } from '../lib/api';
import { useCategories, useExpenses, useMaterials, useSettings, useSuppliers } from '../lib/hooks';
import { EXPENSE_TYPES, METHODS, type PriceHistory, type Product } from '../lib/types';
import { custoComponente, formatBRL, formatNum, formatPct, tentarCalcularPreco, type MetodoLucro } from '../lib/pricing';
import { Badge, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle, fieldError } from '../components/ui';
import { FormField, PanelTitle, Thumb, WithIcon } from '../components/kit';
import { StoreProductPanel, storeBody, storeFormFrom, type StoreForm } from '../components/StoreProductPanel';
import { DraftNotice } from '../components/DraftNotice';
import { loadDraft, useAutosave } from '../lib/draft';
import { ProductStockPanel } from '../components/ProductStockPanel';
import { allowsDecimals, formatQty, qtyProblem, STOCK_UNITS } from '../lib/stockUnits';

type Comp = { key: string; material_id: string; quantity: string };
type Form = {
  name: string; sku: string; category_id: string; description: string; type: 'montado' | 'revenda'; supplier_id: string;
  pricing_method: MetodoLucro; profit_rate: string; purchase_cost: string; additional_cost: string; manual: boolean; manual_price: string;
  stock_min: string; stock_unit: string; initial_stock: string; notes: string; components: Comp[]; expense_ids: number[]; loja: StoreForm;
};
let k = 0;
const newKey = () => `c${++k}`;
/** Versão do formulário guardada no rascunho: sem as chaves internas das linhas de componente. */
type DraftForm = Omit<Form, 'components'> & { components: Omit<Comp, 'key'>[] };
const toDraft = (f: Form): DraftForm => ({ ...f, components: f.components.map(({ key: _k, ...c }) => c) }); // eslint-disable-line @typescript-eslint/no-unused-vars
const fromDraft = (init: Form, d: Partial<DraftForm>): Form => ({
  ...init, ...d, loja: { ...init.loja, ...(d.loja ?? {}) },
  components: Array.isArray(d.components) ? d.components.map((c) => ({ key: newKey(), material_id: String(c.material_id ?? ''), quantity: String(c.quantity ?? '') })) : init.components,
  expense_ids: Array.isArray(d.expense_ids) ? d.expense_ids : init.expense_ids,
});

function ProduceModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const qc = useQueryClient();
  const [qty, setQty] = useState('1');
  const [force, setForce] = useState(false);
  const req = useQuery({
    queryKey: ['req', product.id, qty],
    queryFn: () => api.get<{ material_id: number; name: string; unit: string; required: string; available: string; missing: string }[]>(`/products/${product.id}/requirements?quantity=${qty}`),
    enabled: Number(qty) > 0,
  });
  const produce = useMutation({
    mutationFn: () => api.post('/productions', { product_id: product.id, quantity: qty, allow_negative: force }),
    onSuccess: () => {
      ['materials', 'products', 'product', 'dashboard', 'stock', 'movements'].forEach((x) => qc.invalidateQueries({ queryKey: [x] }));
      onClose();
    },
  });
  const short = req.data?.some((r) => Number(r.missing) > 0);
  return (
    <Modal open onClose={onClose} title={`Produzir ${product.name}`}>
      <div className="space-y-4">
        <Field label="Quantidade a produzir"><NumInput value={qty} onChange={setQty} suffix={product.stock_unit || 'UN'} /></Field>
        <div>
          <div className="label">Materiais que serão baixados do estoque</div>
          <table className="table">
            <thead><tr><th>Material</th><th className="num">Necessário</th><th className="num">Disponível</th></tr></thead>
            <tbody>
              {req.data?.map((r) => (
                <tr key={r.material_id} className={Number(r.missing) > 0 ? 'bg-red-50/60' : ''}>
                  <td>{r.name}</td>
                  <td className="num">{formatNum(r.required)} {r.unit}</td>
                  <td className="num">{formatNum(r.available)} {r.unit}{Number(r.missing) > 0 && <div className="text-xs text-red-700">faltam {formatNum(r.missing)}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {short && <Toggle checked={force} onChange={setForce} label="Produzir mesmo assim (o estoque desses materiais ficará negativo)" />}
        {produce.error && <ErrorBox error={produce.error} />}
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={produce.isPending || (short && !force) || !(Number(qty) > 0)} onClick={() => produce.mutate()}>
            <Factory size={16} /> Confirmar produção
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function ProductEditor() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const { data: cats } = useCategories();
  const { data: sups } = useSuppliers();
  const { data: materials } = useMaterials();
  const { data: expenses } = useExpenses();
  const { data: product, isLoading } = useQuery({ queryKey: ['product', id], queryFn: () => api.get<Product>(`/products/${id}`), enabled: !isNew });
  const { data: history } = useQuery({ queryKey: ['product', id, 'history'], queryFn: () => api.get<PriceHistory[]>(`/products/${id}/history`), enabled: !isNew });
  const [f, setF] = useState<Form | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);
  const [producing, setProducing] = useState(false);
  // Salvamento automático: o que foi preenchido fica guardado no navegador até salvar o produto.
  const draftKey = `produto:${id ?? 'novo'}`;
  const [baseline, setBaseline] = useState<Form | null>(null);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const skipDraft = useRef(false);
  const draftValue = useMemo(() => (f ? toDraft(f) : null), [f]);
  const draftBase = useMemo(() => (baseline ? toDraft(baseline) : null), [baseline]);
  const autosave = useAutosave(draftKey, draftValue, draftBase);
  const prevId = useRef(id);
  useEffect(() => {
    if (prevId.current === id) return;
    prevId.current = id;
    setF(null); setBaseline(null); setRestoredAt(null);
  }, [id]);
  const start = (init: Form) => {
    const draft = skipDraft.current ? null : loadDraft<Partial<DraftForm>>(draftKey);
    skipDraft.current = false;
    setBaseline(init);
    setF(draft ? fromDraft(init, draft.data) : init);
    setRestoredAt(draft ? draft.savedAt : null);
  };
  const discardDraft = () => { autosave.clear(); skipDraft.current = true; setRestoredAt(null); setF(null); };

  useEffect(() => {
    if (f) return;
    if (isNew && settings && expenses) {
      start({
        name: '', sku: '', category_id: '', description: '', type: 'montado', supplier_id: '', pricing_method: settings.default_method,
        profit_rate: settings.default_rate, purchase_cost: '', additional_cost: '', manual: false, manual_price: '', stock_min: '', stock_unit: 'UN', initial_stock: '', notes: '',
        components: [{ key: newKey(), material_id: '', quantity: '1' }], expense_ids: expenses.filter((e) => e.is_default).map((e) => e.id), loja: storeFormFrom(null),
      });
    } else if (product && String(product.id) === id) {
      start({
        name: product.name, sku: product.sku, category_id: product.category_id?.toString() ?? '', description: product.description ?? '',
        type: product.type, supplier_id: product.supplier_id?.toString() ?? '', pricing_method: product.pricing_method, profit_rate: product.profit_rate,
        purchase_cost: product.purchase_cost, additional_cost: product.additional_cost, manual: product.manual_price !== null,
        manual_price: product.manual_price ?? '', stock_min: product.stock_min, stock_unit: product.stock_unit || 'UN', initial_stock: '', notes: product.notes ?? '',
        components: (product.components ?? []).map((c) => ({ key: newKey(), material_id: String(c.material_id), quantity: c.quantity })),
        expense_ids: (product.expenses ?? []).map((e) => e.id), loja: storeFormFrom(product),
      });
    }
  }, [isNew, settings, expenses, product, f]); // eslint-disable-line react-hooks/exhaustive-deps

  const matById = useMemo(() => new Map((materials ?? []).map((m) => [String(m.id), m])), [materials]);

  const lines = useMemo(() => (f?.components ?? []).map((c) => {
    const m = matById.get(c.material_id);
    let cost: Decimal | null = null;
    try { cost = m && c.quantity ? custoComponente({ quantidade: c.quantity, custo_unitario: m.unit_cost }) : null; } catch { cost = null; }
    return { ...c, m, cost };
  }), [f, matById]);

  const materialCost = useMemo(() => {
    if (!f) return new Decimal(0);
    if (f.type === 'revenda') return new Decimal(f.purchase_cost || 0);
    return lines.reduce((a, l) => a.add(l.cost ?? 0), new Decimal(0));
  }, [f, lines]);

  const result = useMemo(() => {
    if (!f) return null;
    const sel = (expenses ?? []).filter((e) => f.expense_ids.includes(e.id)).map((e) => ({ modo: e.mode, valor: e.value }));
    return tentarCalcularPreco({
      custo: materialCost, custoAdicional: f.additional_cost || 0, despesas: sel, metodo: f.pricing_method,
      taxa: f.profit_rate || 0, precoManual: f.manual && f.manual_price !== '' ? f.manual_price : null,
    });
  }, [f, expenses, materialCost]);

  const save = useMutation({
    mutationFn: async () => {
      if (!f) return;
      const body = {
        name: f.name, sku: f.sku, category_id: f.category_id || null, description: f.description || null, type: f.type,
        supplier_id: f.supplier_id || null, pricing_method: f.pricing_method, profit_rate: f.profit_rate || 0,
        purchase_cost: f.type === 'revenda' ? f.purchase_cost || 0 : 0, additional_cost: f.additional_cost || 0,
        manual_price: f.manual && f.manual_price !== '' ? f.manual_price : null, stock_min: f.stock_min || 0, stock_unit: f.stock_unit || 'UN', notes: f.notes || null,
        ...(isNew && f.initial_stock ? { initial_stock: f.initial_stock } : {}),
        components: f.type === 'montado' ? f.components.filter((c) => c.material_id).map((c) => ({ material_id: Number(c.material_id), quantity: c.quantity })) : [],
        expense_ids: f.expense_ids, ...storeBody(f.loja),
      };
      const p = isNew ? await api.post<Product>('/products', body) : await api.put<Product>(`/products/${id}`, body);
      if (photo) await api.upload(`/products/${p.id}/photo`, 'photo', photo);
      return p;
    },
    onSuccess: (p) => {
      if (p) qc.setQueryData(['product', String(p.id)], p);
      ['products', 'dashboard', 'price-table', 'stock', 'movements'].forEach((x) => qc.invalidateQueries({ queryKey: [x] }));
      qc.invalidateQueries({ queryKey: ['product', String(p?.id), 'history'] });
      if (photo) qc.invalidateQueries({ queryKey: ['product', String(p?.id)] });
      autosave.clear();
      setPhoto(null);
      setRestoredAt(null);
      setF(null);
      if (isNew && p) nav(`/produtos/${p.id}`, { replace: true });
    },
  });
  const del = useMutation({
    mutationFn: () => api.del(`/products/${id}`),
    onSuccess: () => { autosave.clear(); qc.invalidateQueries({ queryKey: ['products'] }); nav('/produtos'); },
  });

  if ((!isNew && isLoading) || !f) return <Spinner />;
  const set = <K extends keyof Form>(key: K, v: Form[K]) => setF((s) => (s ? { ...s, [key]: v } : s));
  const setComp = (key: string, patch: Partial<Comp>) => set('components', f.components.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const err = save.error;
  const rateMax = f.pricing_method === 'markup' ? 300 : 95;
  const ratePct = Math.min(100, ((Number(f.profit_rate) || 0) / rateMax) * 100);
  const photoSrc = photoPreview ?? product?.photo_url ?? null;
  const addComp = () => set('components', [...f.components, { key: newKey(), material_id: '', quantity: '1' }]);

  return (
    <>
      <PageHeader title={isNew ? 'Montar produto' : f.name || 'Produto'}
        subtitle={isNew ? 'Monte sua semijoia, adicione os materiais e calcule o custo e o preço de venda' : `${f.sku} · estoque ${formatQty(product?.stock_qty, product?.stock_unit)}`} />
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link to="/produtos" className="inline-flex items-center gap-1 text-sm text-muted hover:text-gold-700"><ArrowLeft size={14} /> Produtos</Link>
        {!isNew && f.type === 'montado' && (product?.components?.length ?? 0) > 0 && (
          <button type="button" className="btn-outline" onClick={() => setProducing(true)}><Factory size={16} /> Produzir</button>
        )}
      </div>
      <DraftNotice restoredAt={restoredAt} savedAt={null} onDiscard={discardDraft} note="Se você tinha escolhido uma foto, escolha de novo." className="mb-4" />

      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_436px]">
        <div className="min-w-0 space-y-5">
          {/* Dados do produto */}
          <section className="card p-4 sm:p-5">
            <div className="flex flex-col gap-5 sm:flex-row">
              <div className="relative h-56 w-full shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#f3e6dc] to-[#e9d6c6] sm:h-[262px] sm:w-[246px]">
                {photoSrc ? <img src={photoSrc} alt="" className="size-full object-cover" /> : (
                  <div className="grid size-full place-items-center text-gold-400"><Gem size={48} strokeWidth={1.2} /></div>
                )}
                <label className="absolute bottom-3 right-3 grid size-10 cursor-pointer place-items-center rounded-full bg-white/90 text-ink shadow-md hover:bg-white" title="Trocar foto">
                  <Pencil size={18} strokeWidth={1.7} />
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                <FormField label="Nome do produto" required error={fieldError(err, 'name')} className="sm:col-span-2">
                  <Input value={f.name} onChange={(e) => set('name', e.target.value)} required placeholder="Ex.: Colar Dourado com Pingente" />
                </FormField>
                <FormField label="Categoria">
                  <WithIcon icon={<Tag size={19} strokeWidth={1.6} />}>
                    <Select className="pl-11" value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
                      <option value="">Sem categoria</option>
                      {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </WithIcon>
                </FormField>
                <FormField label="SKU" error={fieldError(err, 'sku')}>
                  <WithIcon icon={<Barcode size={19} strokeWidth={1.6} />}>
                    <Input className="pl-11" value={f.sku} onChange={(e) => set('sku', e.target.value)} required placeholder="COL-001" />
                  </WithIcon>
                </FormField>
                <FormField label="Descrição" optional className="sm:col-span-2">
                  <textarea className="input min-h-[58px] resize-y" rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} />
                </FormField>
                <FormField label="Tipo">
                  <Select value={f.type} onChange={(e) => set('type', e.target.value as Form['type'])}>
                    <option value="montado">Montado (com componentes)</option>
                    <option value="revenda">Revenda (comprado pronto)</option>
                  </Select>
                </FormField>
                <FormField label="Unidade de medida" required error={fieldError(err, 'stock_unit')}
                  hint={allowsDecimals(f.stock_unit) ? 'Aceita quantidades decimais' : 'Quantidades inteiras'}>
                  <Select value={f.stock_unit} onChange={(e) => set('stock_unit', e.target.value)} required>
                    {Object.entries(STOCK_UNITS).map(([c, l]) => <option key={c} value={c}>{l} ({c})</option>)}
                  </Select>
                </FormField>
                {isNew && (
                  <FormField label="Quantidade atual" optional error={qtyProblem(f.stock_unit, f.initial_stock) ?? fieldError(err, 'initial_stock')} hint="Entra no estoque como movimentação">
                    <NumInput value={f.initial_stock} onChange={(v) => set('initial_stock', v)} suffix={f.stock_unit} />
                  </FormField>
                )}
                <FormField label="Estoque mínimo" error={qtyProblem(f.stock_unit, f.stock_min) ?? fieldError(err, 'stock_min')}>
                  <NumInput value={f.stock_min} onChange={(v) => set('stock_min', v)} suffix={f.stock_unit} />
                </FormField>
                {f.type === 'revenda' && (<>
                  <FormField label="Custo de compra por unidade" required error={fieldError(err, 'purchase_cost')}>
                    <NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} required />
                  </FormField>
                  <FormField label="Fornecedor">
                    <Select value={f.supplier_id} onChange={(e) => set('supplier_id', e.target.value)}>
                      <option value="">—</option>
                      {sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </FormField>
                </>)}
              </div>
            </div>
          </section>

          {/* Estoque */}
          {!isNew && product && <ProductStockPanel product={product} unitChanged={f.stock_unit !== (product.stock_unit || 'UN')} />}

          {/* Componentes */}
          {f.type === 'montado' && (
            <section className="card p-4 sm:p-5">
              <PanelTitle icon={<Layers size={30} strokeWidth={1.5} />} size="lg">
                Componentes do produto <span className="font-normal">(composição da peça)</span>
              </PanelTitle>
              {!materials?.length ? <Empty>Cadastre materiais primeiro em <Link className="text-gold-700 underline" to="/materiais">Materiais</Link>.</Empty> : (<>
                <div className="overflow-x-auto">
                  <table className="table min-w-[720px]">
                    <thead><tr>
                      <th className="w-8">#</th><th>Componente / Material</th><th className="text-center">Quantidade / Medida</th>
                      <th className="text-right">Custo por item</th><th className="text-right">Custo total</th><th className="w-10" />
                    </tr></thead>
                    <tbody>
                      {lines.map((l, i) => (
                        <tr key={l.key}>
                          <td className="text-[15px]">{i + 1}</td>
                          <td>
                            <div className="flex items-center gap-3">
                              <Thumb src={l.m?.photo_url} className="h-11 w-[72px]" />
                              <Select className="min-w-0" value={l.material_id} onChange={(e) => setComp(l.key, { material_id: e.target.value, quantity: matById.get(e.target.value)?.calc_type === 'metro' ? '45' : l.quantity })}>
                                <option value="">Selecione o material</option>
                                {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>)}
                              </Select>
                            </div>
                          </td>
                          <td className="w-40"><NumInput value={l.quantity} onChange={(v) => setComp(l.key, { quantity: v })} suffix={l.m?.consumption_unit ?? ''} /></td>
                          <td className="num text-[15px]">{l.m ? `${formatBRL(l.m.unit_cost)}/${l.m.consumption_unit}` : '—'}</td>
                          <td className="num text-[17px] font-bold text-good">{l.cost ? formatBRL(l.cost) : '—'}</td>
                          <td className="text-center">
                            <button type="button" className="inline-flex p-1.5 text-bad hover:opacity-70" aria-label="Remover componente" onClick={() => set('components', f.components.filter((c) => c.key !== l.key))}>
                              <Trash2 size={20} strokeWidth={1.7} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {fieldError(err, 'components') && <p className="mt-2 text-xs text-bad">{fieldError(err, 'components')}</p>}
                <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <button type="button" onClick={addComp} className="btn-outline h-14 px-12 text-[19px]"><Plus size={22} /> Adicionar componente</button>
                  <div className="flex items-center gap-4 rounded-lg bg-gradient-to-b from-[#ecf6df] to-[#e3f0d1] px-7 py-3">
                    <Coins size={32} strokeWidth={1.5} className="text-[#c98a3b]" />
                    <span className="text-[19px] font-medium">Custo total:</span>
                    <span className="text-[34px] font-bold tabular-nums text-good">{formatBRL(materialCost)}</span>
                  </div>
                </div>
              </>)}
            </section>
          )}

          {/* Despesas */}
          <section className="card p-4 sm:p-5">
            <PanelTitle icon={<Receipt size={24} strokeWidth={1.6} />}>Despesas adicionais</PanelTitle>
            <FormField label="Custo adicional por unidade" hint="Qualquer custo extra fixo além das despesas abaixo" className="max-w-xs">
              <NumInput prefix="R$" value={f.additional_cost} onChange={(v) => set('additional_cost', v)} />
            </FormField>
            <div className="mt-3 space-y-1">
              {!expenses?.length && <p className="text-sm text-muted">Nenhuma despesa cadastrada. Cadastre taxas de cartão, impostos, embalagem etc. em <Link to="/configuracoes" className="text-gold-700 underline">Configurações</Link>.</p>}
              {expenses?.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-sand-50">
                  <span className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-gold-500" checked={f.expense_ids.includes(e.id)}
                      onChange={(ev) => set('expense_ids', ev.target.checked ? [...f.expense_ids, e.id] : f.expense_ids.filter((x) => x !== e.id))} />
                    {e.name} <span className="text-xs text-muted">{EXPENSE_TYPES[e.type]}</span>
                  </span>
                  <Badge tone={e.mode === 'fixo' ? 'neutral' : 'gold'}>{e.mode === 'fixo' ? `${formatBRL(e.value)} / un` : `${formatPct(e.value, 2)} da venda`}</Badge>
                </label>
              ))}
            </div>
          </section>

          <StoreProductPanel value={f.loja} onChange={(v) => set('loja', v)} error={err} product={isNew ? null : product}
            salePrice={result?.ok ? result.r.precoUnitario.toFixed(2) : product?.sale_price} />

          {!isNew && history && (
            <section className="card p-4 sm:p-5">
              <PanelTitle icon={<History size={22} strokeWidth={1.6} />}>Histórico de custo e preço</PanelTitle>
              {!history.length ? <Empty>Sem alterações registradas.</Empty> : (
                <div className="overflow-x-auto"><table className="table">
                  <thead><tr><th>Data</th><th>Motivo</th><th className="text-right">Custo</th><th className="text-right">Preço</th></tr></thead>
                  <tbody>{history.map((h) => (
                    <tr key={h.id}>
                      <td className="whitespace-nowrap text-muted">{new Date(h.created_at).toLocaleString('pt-BR')}</td>
                      <td>{h.reason}</td>
                      <td className="num">{h.old_cost !== null && <span className="text-muted line-through">{formatBRL(h.old_cost)}</span>} {formatBRL(h.new_cost)}</td>
                      <td className="num">{h.old_price !== null && <span className="text-muted line-through">{formatBRL(h.old_price)}</span>} {formatBRL(h.new_price)}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
          )}
        </div>

        {/* Precificação */}
        <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
          <section className="card overflow-hidden">
            <div className="flex items-center gap-4 border-b border-sand-100 bg-white/40 px-5 py-4">
              <Target size={34} strokeWidth={1.6} className="text-[#c98a3b]" />
              <h2 className="text-[26px] font-bold">Precificação</h2>
            </div>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-2">
                {(['markup', 'margem'] as MetodoLucro[]).map((m) => (
                  <button type="button" key={m} onClick={() => set('pricing_method', m)}
                    className={`rounded-lg border px-2 py-2 text-xs leading-tight transition ${f.pricing_method === m ? 'border-gold-400 bg-[#fdf1e0] text-gold-700' : 'border-sand-200 bg-white'}`}>
                    <div className="text-sm font-semibold">{m === 'markup' ? 'Markup' : 'Margem'}</div>{m === 'markup' ? 'lucro sobre o custo' : 'lucro sobre a venda'}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-[19px]">
                    {f.pricing_method === 'markup' ? 'Markup' : 'Margem de lucro'}
                    <span title={METHODS[f.pricing_method]} className="text-ink/70"><CircleHelp size={20} strokeWidth={1.6} /></span>
                  </span>
                  <div className="w-28"><NumInput suffix="%" value={f.profit_rate} onChange={(v) => set('profit_rate', v)} /></div>
                </div>
                <input type="range" min={0} max={rateMax} step={1} value={Math.min(Number(f.profit_rate) || 0, rateMax)} aria-label="Taxa de lucro"
                  onChange={(e) => set('profit_rate', e.target.value)}
                  className="mt-5 h-1.5 w-full cursor-pointer appearance-none rounded-full accent-gold-500"
                  style={{ background: `linear-gradient(90deg, #d59a3b ${ratePct}%, #e6e0e2 ${ratePct}%)` }} />
                <div className="mt-2 flex justify-between text-[15px]"><span>0%</span><span>{rateMax}%</span></div>
                {fieldError(err, 'profit_rate') && <p className="mt-1 text-xs text-bad">{fieldError(err, 'profit_rate')}</p>}
              </div>
              <Toggle checked={f.manual} onChange={(v) => set('manual', v)} label="Definir preço de venda manualmente" />
              {f.manual && <NumInput prefix="R$" value={f.manual_price} onChange={(v) => set('manual_price', v)} placeholder="Preço manual" />}

              {result?.ok ? (<>
                <div className="rounded-lg bg-gradient-to-b from-[#ecf6df] to-[#e3f0d1] px-5 py-4">
                  <div className="flex items-center gap-4">
                    <Tag size={34} strokeWidth={1.6} className="text-good" />
                    <span className="text-[22px] font-semibold">{result.r.precoManual ? 'Preço de venda (manual)' : 'Preço de venda'}</span>
                  </div>
                  <div className="pl-[50px] text-[46px] font-bold leading-tight tracking-tight text-good tabular-nums">{formatBRL(result.r.precoUnitario)}</div>
                </div>
                <dl className="rounded-lg border border-sand-100 bg-white/50 px-4 text-[16px]">
                  {[
                    [<Coins key="i" size={22} strokeWidth={1.6} />, 'Custo da peça', formatBRL(result.r.custoUnitario)],
                    [<TrendingUp key="i" size={22} strokeWidth={1.8} />, 'Lucro por peça', formatBRL(result.r.lucroUnitario)],
                    [<Percent key="i" size={22} strokeWidth={1.8} />, 'Margem de lucro', formatPct(result.r.margemReal)],
                    [<BarChart3 key="i" size={22} strokeWidth={2.2} />, 'Markup (sobre o custo)', formatPct(result.r.markupReal)],
                  ].map(([icon, label, value], i) => (
                    <div key={i} className="flex items-center gap-3 border-b border-sand-100 py-3 last:border-0">
                      <span className="text-[#c98a3b]">{icon}</span>
                      <dt className="flex-1">{label}</dt>
                      <dd className={`font-semibold tabular-nums ${label === 'Lucro por peça' && result.r.lucroUnitario.isNegative() ? 'text-bad' : ''}`}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </>) : <p className="rounded-lg bg-red-50 p-3 text-sm text-bad">{result?.erro}</p>}

              {err && <ErrorBox error={err} />}
              <button className="btn-primary h-[70px] w-full text-[24px]" disabled={save.isPending || !result?.ok}>
                <Check size={32} strokeWidth={2.4} /> {save.isPending ? 'Salvando…' : 'Salvar produto'}
              </button>
              <DraftNotice restoredAt={null} savedAt={autosave.savedAt} onDiscard={discardDraft} className="justify-center" />
              {!isNew && <button type="button" className="btn-danger w-full" onClick={() => confirm('Excluir este produto?') && del.mutate()}><Trash2 size={16} /> Excluir produto</button>}
            </div>
          </section>
        </div>
      </form>
      {producing && product && <ProduceModal product={product} onClose={() => setProducing(false)} />}
    </>
  );
}
