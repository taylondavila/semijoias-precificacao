import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Download, Printer, Percent, Search, ArrowUpDown, AlertTriangle, ArrowUp, BarChart3, Box, ChevronLeft, ChevronRight, Copy, Filter, Pencil,
  ShoppingCart, Tag, Trash2, Trophy,
} from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories, useSettings } from '../lib/hooks';
import type { Product } from '../lib/types';
import { formatBRL, formatPct, type MetodoLucro } from '../lib/pricing';
import { Badge, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';
import { CategoryChip, Kpi, PanelTitle, Pill, Thumb, WithIcon } from '../components/kit';

type Row = Product & { category?: { id: number; name: string } | null };

function BulkModal({ ids, categoryId, onClose }: { ids: number[]; categoryId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const [method, setMethod] = useState<MetodoLucro>(settings?.default_method ?? 'markup');
  const [rate, setRate] = useState(settings?.default_rate ?? '100');
  const [clear, setClear] = useState(false);
  const scope = ids.length ? `${ids.length} produto(s) selecionado(s)` : categoryId ? 'todos os produtos da categoria filtrada' : 'todos os produtos';
  const run = useMutation({
    mutationFn: () => api.post<{ updated: number; errors: { name: string; error: string }[] }>('/price-table/bulk-update', {
      product_ids: ids.length ? ids : undefined, category_id: !ids.length && categoryId ? categoryId : undefined, method, rate, clear_manual_price: clear,
    }),
    onSuccess: (r) => {
      ['price-table', 'products', 'product', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (!r.errors.length) onClose();
    },
  });
  return (
    <Modal open onClose={onClose} title="Atualizar margem em massa">
      <div className="space-y-3">
        <p className="text-sm text-muted">Aplica para <b className="text-ink">{scope}</b>. Os preços são recalculados e o histórico é registrado.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Método">
            <Select value={method} onChange={(e) => setMethod(e.target.value as MetodoLucro)}>
              <option value="markup">Markup (lucro sobre o custo)</option><option value="margem">Margem (lucro sobre a venda)</option>
            </Select>
          </Field>
          <Field label="Taxa"><NumInput suffix="%" value={rate} onChange={setRate} /></Field>
        </div>
        <Toggle checked={clear} onChange={setClear} label="Remover preços definidos manualmente" />
        {run.error && <ErrorBox error={run.error} />}
        {run.data?.errors.length ? (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {run.data.updated} atualizados. Com erro: {run.data.errors.map((e) => `${e.name} (${e.error})`).join('; ')}
          </div>
        ) : null}
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Fechar</button><button className="btn-primary" disabled={run.isPending} onClick={() => run.mutate()}>Aplicar</button></div>
      </div>
    </Modal>
  );
}

const MARGIN_FILTERS: Record<string, [string, (p: Row, expected: number) => boolean]> = {
  '': ['Todas', () => true],
  below: ['Abaixo da esperada', (p, e) => p.real_margin !== null && Number(p.real_margin) < e],
  above: ['Na meta ou acima', (p, e) => p.real_margin !== null && Number(p.real_margin) >= e],
  negative: ['Com prejuízo', (p) => Number(p.unit_profit) < 0],
  error: ['Com erro de precificação', (p) => !!p.pricing_error],
};
const MEDALS = ['bg-[radial-gradient(circle_at_35%_30%,#f7d27e,#d9a23a)]', 'bg-[radial-gradient(circle_at_35%_30%,#e4e4e4,#a9a9a9)]', 'bg-[radial-gradient(circle_at_35%_30%,#e5a27a,#b8642f)]'];
const brlNum = (v: string | number) => formatBRL(v);

export default function PriceTable() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data: cats } = useCategories();
  const { data: settings } = useSettings();
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<{ cards: Record<string, string | number> }>('/dashboard') });
  // rascunho dos filtros, aplicado ao clicar em Filtrar (ou Enter na busca)
  const [draft, setDraft] = useState({ search: '', cat: '', margin: '' });
  const [applied, setApplied] = useState(draft);
  const [sort, setSort] = useState('name');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [sel, setSel] = useState<number[]>([]);
  const [bulk, setBulk] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const params = { search: applied.search, category_id: applied.cat, sort, dir };
  const { data, isLoading } = useQuery({ queryKey: ['price-table', params], queryFn: () => api.get<Row[]>(`/price-table${qs(params)}`) });
  const expected = Number(settings?.expected_margin ?? 0);
  const marginKey = applied.margin;
  const rows = useMemo(() => (data ?? []).filter((p) => MARGIN_FILTERS[marginKey][1](p, expected)), [data, marginKey, expected]);
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const cur = Math.min(page, pages);
  const visible = rows.slice((cur - 1) * perPage, cur * perPage);
  const top = useMemo(() => [...rows].filter((p) => !p.pricing_error).sort((a, b) => Number(b.unit_profit) - Number(a.unit_profit)).slice(0, 3), [rows]);
  const chart = visible.slice(0, 4).map((p) => ({ name: p.name, unit_cost: Number(p.unit_cost), sale_price: Number(p.sale_price) }));
  const c = dash?.cards;
  const profitPct = c && Number(c.product_stock_cost) > 0 ? (Number(c.potential_profit) / Number(c.product_stock_cost)) * 100 : null;

  const apply = () => { setApplied(draft); setPage(1); };
  const sortBy = (s: string) => { if (sort === s) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(s); setDir(s === 'name' ? 'asc' : 'desc'); } };
  const h = (k: string, children: string, align = '') => (
    <th key={k} className={align}>
      <button className="inline-flex items-center gap-1" onClick={() => sortBy(k)}>{children}<ArrowUpDown size={12} className={sort === k ? 'text-gold-600' : 'opacity-30'} /></button>
    </th>
  );

  const del = useMutation({
    mutationFn: (id: number) => api.del(`/products/${id}`),
    onSuccess: () => ['price-table', 'products', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
    onError: (e: Error) => alert(e.message),
  });
  const dup = useMutation({
    mutationFn: async (id: number) => {
      const p = await api.get<Product>(`/products/${id}`);
      return api.post<Product>('/products', {
        name: `${p.name} (cópia)`, sku: `${p.sku}-COPIA-${Date.now().toString(36).slice(-4).toUpperCase()}`, category_id: p.category_id,
        description: p.description, type: p.type, supplier_id: p.supplier_id, pricing_method: p.pricing_method, profit_rate: p.profit_rate,
        purchase_cost: p.purchase_cost, additional_cost: p.additional_cost, manual_price: p.manual_price, stock_min: p.stock_min, notes: p.notes,
        components: (p.components ?? []).map((x) => ({ material_id: x.material_id, quantity: x.quantity })), expense_ids: (p.expenses ?? []).map((e) => e.id),
      });
    },
    onSuccess: (p) => {
      ['price-table', 'products', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      nav(`/produtos/${p.id}`);
    },
    onError: (e: Error) => alert(e.message),
  });

  const marginTone = (p: Row) => (p.real_margin === null ? 'warn' : Number(p.unit_profit) < 0 ? 'bad' : Number(p.real_margin) < expected ? 'warn' : 'good');

  return (
    <>
      <PageHeader title="Tabela de preços" subtitle="Consulte os preços, margens e lucratividade dos seus produtos" />

      <div className="no-print mb-5 grid gap-4 md:grid-cols-3">
        <Kpi icon={<Box size={44} strokeWidth={1.3} />} label="Custo total do estoque" value={c ? brlNum(c.stock_cost) : '—'} inline />
        <Kpi icon={<ShoppingCart size={44} strokeWidth={1.3} />} label="Valor estimado de venda" value={c ? brlNum(c.stock_sale_value) : '—'} valueCls="text-good" inline />
        <Kpi icon={<BarChart3 size={40} strokeWidth={2.2} />} label="Lucro potencial" value={c ? brlNum(c.potential_profit) : '—'} valueCls="text-good" inline>
          {profitPct !== null && <Pill><ArrowUp size={15} strokeWidth={2.4} className="mr-1" />{formatPct(profitPct)}</Pill>}
        </Kpi>
      </div>

      <section className="card p-4 sm:p-5">
        <PanelTitle icon={<Tag size={34} strokeWidth={1.5} />} size="lg" subtitle="Lista de produtos com custo, preço de venda, lucro e margem de lucro"
          right={<div className="no-print flex flex-wrap gap-2">
            <button className="btn-outline" onClick={() => setBulk(true)}><Percent size={17} /> Margem em massa</button>
            <button className="btn-outline" onClick={() => api.download(`/price-table/export${qs(params)}`, `tabela-de-precos.csv`)}><Download size={17} /> Exportar CSV</button>
            <button className="btn-primary" onClick={() => window.print()}><Printer size={17} /> Imprimir</button>
          </div>}>
          Tabela de preços
        </PanelTitle>

        <form className="no-print mb-4 mt-2 grid items-center gap-3 lg:grid-cols-[minmax(0,1.3fr)_auto_minmax(0,1fr)_auto_minmax(0,0.85fr)_auto]"
          onSubmit={(e) => { e.preventDefault(); apply(); }}>
          <WithIcon icon={<Search size={19} strokeWidth={1.8} className="text-ink/70" />}>
            <Input className="pl-11" placeholder="Pesquisar produto..." value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
          </WithIcon>
          <span className="text-[15px] font-medium">Categoria</span>
          <Select value={draft.cat} onChange={(e) => setDraft({ ...draft, cat: e.target.value })}>
            <option value="">Todas as categorias</option>
            {cats?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <span className="text-[15px] font-medium">Margem de lucro</span>
          <Select value={draft.margin} onChange={(e) => setDraft({ ...draft, margin: e.target.value })}>
            {Object.entries(MARGIN_FILTERS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </Select>
          <button className="btn-primary h-[46px] px-6"><Filter size={18} /> Filtrar</button>
        </form>

        {isLoading ? <Spinner /> : !rows.length ? <Empty>Nenhum produto encontrado.</Empty> : (<>
          <div className="overflow-x-auto">
            <table className="table min-w-[900px]">
              <thead><tr>
                <th className="no-print w-8"><input type="checkbox" aria-label="Selecionar todos" className="accent-gold-500" checked={sel.length > 0 && sel.length === rows.length} onChange={(e) => setSel(e.target.checked ? rows.map((d) => d.id) : [])} /></th>
                {h('name', 'Produto')}{h('sku', 'SKU', 'text-center')}{h('cost', 'Custo unitário', 'text-right')}{h('price', 'Preço de venda', 'text-right')}
                {h('profit', 'Lucro por unidade', 'text-center')}{h('margin', 'Margem', 'text-center')}<th className="no-print text-center">Ações</th>
              </tr></thead>
              <tbody>{visible.map((p) => (
                <tr key={p.id}>
                  <td className="no-print"><input type="checkbox" aria-label={`Selecionar ${p.name}`} className="accent-gold-500" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} /></td>
                  <td>
                    <Link to={`/produtos/${p.id}`} className="flex items-center gap-4 hover:text-gold-700">
                      <Thumb src={p.photo_url} className="h-14 w-24" />
                      <div className="min-w-0">
                        <div className="text-[16px] font-medium">{p.name}{p.manual_price !== null && <span className="ml-2 align-middle"><Badge tone="gold">manual</Badge></span>}</div>
                        {p.category && <div className="mt-1"><CategoryChip>{p.category.name}</CategoryChip></div>}
                        {p.pricing_error && <div className="mt-1 flex items-center gap-1 text-xs text-bad"><AlertTriangle size={12} />{p.pricing_error}</div>}
                      </div>
                    </Link>
                  </td>
                  <td className="text-center text-[15px]">{p.sku}</td>
                  <td className="num text-[16px] font-medium">{formatBRL(p.unit_cost)}</td>
                  <td className="num text-[16px] font-medium">{formatBRL(p.sale_price)}</td>
                  <td className="text-center text-[16px]"><Pill tone={Number(p.unit_profit) < 0 ? 'bad' : 'good'}>{formatBRL(p.unit_profit)}</Pill></td>
                  <td className="text-center text-[16px]"><Pill tone={marginTone(p)}>{formatPct(p.real_margin)}</Pill></td>
                  <td className="no-print whitespace-nowrap text-center">
                    <Link to={`/produtos/${p.id}`} className="inline-flex p-1.5 text-ink/80 hover:text-gold-700" aria-label={`Editar ${p.name}`}><Pencil size={20} strokeWidth={1.6} /></Link>
                    <button className="ml-2 inline-flex p-1.5 text-ink/80 hover:text-gold-700 disabled:opacity-40" aria-label={`Duplicar ${p.name}`} disabled={dup.isPending} onClick={() => dup.mutate(p.id)}><Copy size={20} strokeWidth={1.6} /></button>
                    <button className="ml-2 inline-flex p-1.5 text-bad hover:opacity-70" aria-label={`Excluir ${p.name}`} onClick={() => confirm(`Excluir ${p.name}?`) && del.mutate(p.id)}><Trash2 size={20} strokeWidth={1.6} /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 text-[15px]">
            <span>Mostrando {(cur - 1) * perPage + 1} a {Math.min(cur * perPage, rows.length)} de {rows.length} produtos</span>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2">Itens por página:
                <Select className="w-20 py-1.5" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
                  {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </label>
              <nav className="flex items-center gap-1" aria-label="Paginação">
                <button className="grid size-9 place-items-center rounded-md hover:bg-sand-50 disabled:opacity-30" disabled={cur === 1} onClick={() => setPage(cur - 1)} aria-label="Página anterior"><ChevronLeft size={18} /></button>
                {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - cur) <= 2).map((n, i, arr) => (
                  <span key={n} className="flex items-center gap-1">
                    {i > 0 && n - arr[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
                    <button onClick={() => setPage(n)} className={`grid size-9 place-items-center rounded-md font-medium ${n === cur ? 'bg-gradient-to-b from-[#c9914a] to-[#bd843a] text-white' : 'hover:bg-sand-50'}`}>{n}</button>
                  </span>
                ))}
                <button className="grid size-9 place-items-center rounded-md hover:bg-sand-50 disabled:opacity-30" disabled={cur === pages} onClick={() => setPage(cur + 1)} aria-label="Próxima página"><ChevronRight size={18} /></button>
              </nav>
            </div>
          </div>
        </>)}
        <p className="mt-3 text-xs text-muted">Margem = lucro ÷ preço de venda, já descontadas as despesas sobre a venda. Margens abaixo de {formatPct(expected, 0)} (definida em Configurações) aparecem em amarelo.</p>
      </section>

      {rows.length > 0 && (
        <div className="no-print mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <section className="card p-4 sm:p-5">
            <PanelTitle icon={<BarChart3 size={26} strokeWidth={2.2} />}>Comparativo: Custo x Preço de Venda</PanelTitle>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chart} margin={{ left: 4, right: 4, top: 4 }} barGap={6} barCategoryGap="22%">
                <CartesianGrid stroke="#efe6df" vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: '#d9cfc8' }} interval={0} tick={{ fill: '#2f1821', fontSize: 13 }}
                  tickFormatter={(v: string) => (v.length > 18 ? v.slice(0, 17) + '…' : v)} />
                <YAxis tickLine={false} axisLine={{ stroke: '#d9cfc8' }} width={72} tick={{ fill: '#2f1821', fontSize: 13 }} tickFormatter={(v: number) => formatBRL(v)} />
                <Tooltip formatter={(v) => formatBRL(Number(v))} cursor={{ fill: '#f7efe8' }} />
                <Legend verticalAlign="top" iconType="circle" iconSize={13} wrapperStyle={{ fontSize: 14, paddingBottom: 8 }} formatter={(v) => <span className="text-ink">{v}</span>} />
                <Bar dataKey="unit_cost" name="Custo" fill="#f3c29a" radius={[3, 3, 0, 0]} maxBarSize={62} />
                <Bar dataKey="sale_price" name="Preço de Venda" fill="#d79a35" radius={[3, 3, 0, 0]} maxBarSize={62} />
              </BarChart>
            </ResponsiveContainer>
          </section>
          <section className="card p-4 sm:p-5">
            <PanelTitle icon={<Trophy size={28} strokeWidth={1.6} />}>Produtos mais lucrativos</PanelTitle>
            <ul className="divide-y divide-sand-100">
              {top.map((p, i) => (
                <li key={p.id}>
                  <Link to={`/produtos/${p.id}`} className="flex items-center gap-4 py-2 hover:opacity-80">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-ink shadow-inner ${MEDALS[i]}`}>{i + 1}</span>
                    <Thumb src={p.photo_url} className="h-12 w-20" />
                    <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{p.name}</span>
                    <span className="hidden text-[15px] sm:inline">Lucro:</span>
                    <span className="w-24 text-right text-[18px] font-bold tabular-nums text-good">{formatBRL(p.unit_profit)}</span>
                    <span className="hidden text-[15px] sm:inline">Margem:</span>
                    <Pill tone={marginTone(p)}>{formatPct(p.real_margin)}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {bulk && <BulkModal ids={sel} categoryId={applied.cat} onClose={() => setBulk(false)} />}
    </>
  );
}
