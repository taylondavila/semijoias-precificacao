import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Factory, ImagePlus, History } from 'lucide-react';
import Decimal from 'decimal.js';
import { api } from '../lib/api';
import { useCategories, useExpenses, useMaterials, useSettings, useSuppliers } from '../lib/hooks';
import { EXPENSE_TYPES, METHODS, type PriceHistory, type Product } from '../lib/types';
import { custoComponente, formatBRL, formatNum, formatPct, tentarCalcularPreco, type MetodoLucro } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle, fieldError } from '../components/ui';
import PriceSummary from '../components/PriceSummary';

type Comp = { key: string; material_id: string; quantity: string };
type Form = {
  name: string; sku: string; category_id: string; description: string; type: 'montado' | 'revenda'; supplier_id: string;
  pricing_method: MetodoLucro; profit_rate: string; purchase_cost: string; additional_cost: string; manual: boolean; manual_price: string;
  stock_min: string; notes: string; components: Comp[]; expense_ids: number[];
};
let k = 0;
const newKey = () => `c${++k}`;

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
        <Field label="Quantidade a produzir"><NumInput value={qty} onChange={setQty} suffix="un" /></Field>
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
  const [producing, setProducing] = useState(false);

  useEffect(() => {
    if (f) return;
    if (isNew && settings && expenses) {
      setF({
        name: '', sku: '', category_id: '', description: '', type: 'montado', supplier_id: '', pricing_method: settings.default_method,
        profit_rate: settings.default_rate, purchase_cost: '', additional_cost: '', manual: false, manual_price: '', stock_min: '', notes: '',
        components: [{ key: newKey(), material_id: '', quantity: '1' }], expense_ids: expenses.filter((e) => e.is_default).map((e) => e.id),
      });
    } else if (product) {
      setF({
        name: product.name, sku: product.sku, category_id: product.category_id?.toString() ?? '', description: product.description ?? '',
        type: product.type, supplier_id: product.supplier_id?.toString() ?? '', pricing_method: product.pricing_method, profit_rate: product.profit_rate,
        purchase_cost: product.purchase_cost, additional_cost: product.additional_cost, manual: product.manual_price !== null,
        manual_price: product.manual_price ?? '', stock_min: product.stock_min, notes: product.notes ?? '',
        components: (product.components ?? []).map((c) => ({ key: newKey(), material_id: String(c.material_id), quantity: c.quantity })),
        expense_ids: (product.expenses ?? []).map((e) => e.id),
      });
    }
  }, [isNew, settings, expenses, product, f]);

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
        manual_price: f.manual && f.manual_price !== '' ? f.manual_price : null, stock_min: f.stock_min || 0, notes: f.notes || null,
        components: f.type === 'montado' ? f.components.filter((c) => c.material_id).map((c) => ({ material_id: Number(c.material_id), quantity: c.quantity })) : [],
        expense_ids: f.expense_ids,
      };
      const p = isNew ? await api.post<Product>('/products', body) : await api.put<Product>(`/products/${id}`, body);
      if (photo) await api.upload(`/products/${p.id}/photo`, 'photo', photo);
      return p;
    },
    onSuccess: (p) => {
      if (p) qc.setQueryData(['product', String(p.id)], p);
      ['products', 'dashboard', 'price-table'].forEach((x) => qc.invalidateQueries({ queryKey: [x] }));
      qc.invalidateQueries({ queryKey: ['product', String(p?.id), 'history'] });
      if (photo) qc.invalidateQueries({ queryKey: ['product', String(p?.id)] });
      setPhoto(null);
      setF(null);
      if (isNew && p) nav(`/produtos/${p.id}`, { replace: true });
    },
  });
  const del = useMutation({
    mutationFn: () => api.del(`/products/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['products'] }); nav('/produtos'); },
  });

  if ((!isNew && isLoading) || !f) return <Spinner />;
  const set = <K extends keyof Form>(key: K, v: Form[K]) => setF((s) => (s ? { ...s, [key]: v } : s));
  const setComp = (key: string, patch: Partial<Comp>) => set('components', f.components.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const err = save.error;

  return (
    <>
      <Link to="/produtos" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-gold-700"><ArrowLeft size={14} /> Produtos</Link>
      <PageHeader title={isNew ? 'Novo produto' : f.name} subtitle={isNew ? 'Monte a peça e defina o preço' : `${f.sku} · estoque ${formatNum(product?.stock_qty, 0)} un`}
        actions={!isNew && f.type === 'montado' && (product?.components?.length ?? 0) > 0 ? (
          <button className="btn-outline" onClick={() => setProducing(true)}><Factory size={16} /> Produzir</button>
        ) : undefined} />

      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <Card title="Dados do produto">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome" error={fieldError(err, 'name')}><Input value={f.name} onChange={(e) => set('name', e.target.value)} required /></Field>
              <Field label="Código SKU" error={fieldError(err, 'sku')}><Input value={f.sku} onChange={(e) => set('sku', e.target.value)} required /></Field>
              <Field label="Categoria">
                <Select value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
                  <option value="">Sem categoria</option>
                  {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Tipo">
                <Select value={f.type} onChange={(e) => set('type', e.target.value as Form['type'])}>
                  <option value="montado">Montado (com composição de materiais)</option>
                  <option value="revenda">Revenda (comprado pronto)</option>
                </Select>
              </Field>
              {f.type === 'revenda' && (<>
                <Field label="Custo de compra por unidade" error={fieldError(err, 'purchase_cost')}><NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} required /></Field>
                <Field label="Fornecedor">
                  <Select value={f.supplier_id} onChange={(e) => set('supplier_id', e.target.value)}>
                    <option value="">—</option>
                    {sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
              </>)}
              <Field label="Descrição" className="sm:col-span-2"><Input value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
              <Field label="Estoque mínimo (un)"><NumInput value={f.stock_min} onChange={(v) => set('stock_min', v)} /></Field>
              <Field label="Foto (opcional)">
                <label className="input flex cursor-pointer items-center gap-2 text-muted"><ImagePlus size={16} />{photo?.name ?? (product?.photo_url ? 'Trocar imagem' : 'Escolher imagem')}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                </label>
              </Field>
            </div>
          </Card>

          {f.type === 'montado' && (
            <Card title="Composição" actions={<button type="button" className="btn-outline" onClick={() => set('components', [...f.components, { key: newKey(), material_id: '', quantity: '1' }])}><Plus size={16} /> Material</button>}>
              {!materials?.length ? <Empty>Cadastre materiais primeiro em <Link className="text-gold-700 underline" to="/materiais">Materiais</Link>.</Empty> : (
                <div className="space-y-2">
                  <div className="hidden grid-cols-[1fr_130px_110px_110px_40px] gap-2 px-1 text-xs font-medium uppercase tracking-wide text-muted sm:grid">
                    <span>Material</span><span>Quantidade</span><span className="text-right">Custo unit.</span><span className="text-right">Custo</span><span />
                  </div>
                  {lines.map((l) => (
                    <div key={l.key} className="grid grid-cols-[1fr_40px] gap-2 rounded-xl border border-sand-100 p-2 sm:grid-cols-[1fr_130px_110px_110px_40px] sm:items-center sm:border-0 sm:p-0">
                      <Select value={l.material_id} onChange={(e) => setComp(l.key, { material_id: e.target.value, quantity: matById.get(e.target.value)?.calc_type === 'metro' ? '45' : l.quantity })}>
                        <option value="">Selecione o material</option>
                        {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>)}
                      </Select>
                      <button type="button" className="btn-danger p-2 sm:order-last" aria-label="Remover" onClick={() => set('components', f.components.filter((c) => c.key !== l.key))}><Trash2 size={16} /></button>
                      <div className="col-span-2 grid grid-cols-3 gap-2 sm:col-span-3 sm:grid-cols-[130px_110px_110px]">
                        <NumInput value={l.quantity} onChange={(v) => setComp(l.key, { quantity: v })} suffix={l.m?.consumption_unit ?? ''} />
                        <div className="self-center text-right text-sm text-muted tabular-nums">{l.m ? `${formatBRL(l.m.unit_cost)}/${l.m.consumption_unit}` : '—'}</div>
                        <div className="self-center text-right font-medium tabular-nums">{l.cost ? formatBRL(l.cost) : '—'}</div>
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-sand-100 px-1 pt-3 font-semibold">
                    <span>Custo total dos materiais</span><span className="font-serif text-xl tabular-nums">{formatBRL(materialCost)}</span>
                  </div>
                  {fieldError(err, 'components') && <p className="text-xs text-red-700">{fieldError(err, 'components')}</p>}
                </div>
              )}
            </Card>
          )}

          <Card title="Despesas adicionais">
            <Field label="Custo adicional por unidade" hint="Qualquer custo extra fixo além das despesas abaixo"><NumInput prefix="R$" value={f.additional_cost} onChange={(v) => set('additional_cost', v)} /></Field>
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
          </Card>

          {!isNew && history && (
            <Card title={<span className="flex items-center gap-2"><History size={18} /> Histórico de custo e preço</span>}>
              {!history.length ? <Empty>Sem alterações registradas.</Empty> : (
                <div className="overflow-x-auto"><table className="table">
                  <thead><tr><th>Data</th><th>Motivo</th><th className="num">Custo</th><th className="num">Preço</th></tr></thead>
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
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card title="Precificação">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(['markup', 'margem'] as MetodoLucro[]).map((m) => (
                  <button type="button" key={m} onClick={() => set('pricing_method', m)} className={`rounded-xl border px-2 py-2 text-xs leading-tight transition ${f.pricing_method === m ? 'border-gold-400 bg-gold-300/15 text-gold-700' : 'border-sand-200 bg-white'}`}>
                    <div className="text-sm font-medium">{m === 'markup' ? 'Markup' : 'Margem'}</div>{m === 'markup' ? 'lucro sobre o custo' : 'lucro sobre a venda'}
                  </button>
                ))}
              </div>
              <Field label={f.pricing_method === 'markup' ? 'Markup desejado' : 'Margem desejada'} error={fieldError(err, 'profit_rate')} hint={METHODS[f.pricing_method]}>
                <NumInput suffix="%" value={f.profit_rate} onChange={(v) => set('profit_rate', v)} />
              </Field>
              <Toggle checked={f.manual} onChange={(v) => set('manual', v)} label="Definir preço de venda manualmente" />
              {f.manual && <NumInput prefix="R$" value={f.manual_price} onChange={(v) => set('manual_price', v)} placeholder="Preço manual" />}
            </div>
            <div className="mt-4 rounded-xl bg-sand-50 p-3">
              {result?.ok ? <PriceSummary r={result.r} /> : <p className="text-sm text-red-700">{result?.erro}</p>}
            </div>
            {err && <div className="mt-3"><ErrorBox error={err} /></div>}
            <div className="mt-4 flex flex-col gap-2">
              <button className="btn-primary" disabled={save.isPending || !result?.ok}>{save.isPending ? 'Salvando…' : 'Salvar produto'}</button>
              {!isNew && <button type="button" className="btn-danger" onClick={() => confirm('Excluir este produto?') && del.mutate()}><Trash2 size={16} /> Excluir</button>}
            </div>
          </Card>
        </div>
      </form>
      {producing && product && <ProduceModal product={product} onClose={() => setProducing(false)} />}
    </>
  );
}
