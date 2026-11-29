import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowDown, ArrowUp, BarChart3, Box, Calculator, CircleHelp, Clock, Gem, HandCoins, Layers, Pencil, Plus,
  ShoppingCart, Tag, Trash2, Trophy,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Decimal from 'decimal.js';
import { api } from '../lib/api';
import { useSettings } from '../lib/hooks';
import { formatBRL, formatPct, tentarCalcularPreco, type MetodoLucro } from '../lib/pricing';
import { Empty, NumInput, PageHeader, Spinner } from '../components/ui';

interface Slim {
  id: number; name: string; sku: string; category: string | null; photo_url?: string | null;
  unit_cost: string; sale_price: string; unit_profit: string; real_margin: string;
}
interface Dash {
  cards: Record<string, string | number>;
  top_margin: Slim[]; bottom_margin: Slim[]; most_profitable: Slim[]; latest?: Slim[];
  cost_by_category: { category: string; products: number; total_cost: string; avg_cost: string }[];
  by_type: { type: string; count: number }[];
  cost_vs_price: Slim[];
}

const COLORS = { cost: '#f3c29a', sale: '#d79a35' };
const PIE = ['#e3aa52', '#f6cf93', '#f1ab96', '#d3a9d6', '#b55a9b', '#dcc6e6', '#c9b08a', '#9fb8a0'];
const panel = 'card p-4 sm:p-5';

function PanelTitle({ icon, children, tone = 'text-[#c98a3b]', right }: { icon: ReactNode; children: ReactNode; tone?: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-3 text-[18px] font-semibold">
        <span className={tone}>{icon}</span>
        {children}
      </h2>
      {right}
    </div>
  );
}

function Thumb({ src, className = 'h-9 w-16' }: { src?: string | null; className?: string }) {
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded-md object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-md bg-[#f6eee8] text-gold-400`}>
      <Gem size={16} strokeWidth={1.5} />
    </span>
  );
}

function Kpi({ icon, label, value, children, valueCls = '' }: { icon: ReactNode; label: ReactNode; value: string; children?: ReactNode; valueCls?: string }) {
  return (
    <div className="card flex items-start gap-5 px-5 py-4">
      <span className="mt-0.5 text-[#c78a3f]">{icon}</span>
      <div className="min-w-0">
        <div className="text-[15px] leading-snug text-ink">{label}</div>
        <div className={`mt-2 text-2xl font-bold tabular-nums tracking-tight xl:text-[25px] ${valueCls}`}>{value}</div>
        {children}
      </div>
    </div>
  );
}

function RankCard({ title, items, good }: { title: string; items: Slim[]; good: boolean }) {
  return (
    <section
      className={`card p-4 sm:p-5 ${good ? 'bg-gradient-to-b from-[#f4f6e9] via-[#f8f8ee] to-[#f4f6e5]' : 'bg-gradient-to-b from-[#fdf3ee] via-[#fdf2ef] to-[#feebe7]'}`}
    >
      <PanelTitle
        icon={good ? <Trophy size={22} strokeWidth={1.7} /> : <ArrowDown size={22} strokeWidth={2} />}
        tone={good ? 'text-[#4f8a2c]' : 'text-bad'}
      >
        {title}
      </PanelTitle>
      {items.length ? (
        <ul className="divide-y divide-[#dcd2c8]/60">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/produtos/${p.id}`} className="flex items-center gap-3 py-1.5 hover:opacity-80">
                <Thumb src={p.photo_url} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{p.name}</span>
                <span className="text-sm text-ink/80">Margem:</span>
                <span className={`w-16 text-right text-lg font-bold tabular-nums ${good ? 'text-good' : 'text-bad'}`}>{formatPct(p.real_margin)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nenhum produto precificado ainda.</Empty>
      )}
    </section>
  );
}

function Help({ text }: { text: string }) {
  return (
    <span title={text} className="text-muted">
      <CircleHelp size={15} strokeWidth={1.6} />
    </span>
  );
}

function QuickCalculator() {
  const { data: settings } = useSettings();
  const [cost, setCost] = useState('');
  const [extra, setExtra] = useState('');
  const [qty, setQty] = useState('1');
  const [method, setMethod] = useState<MetodoLucro | null>(null);
  const [rate, setRate] = useState<string | null>(null);
  const m = method ?? settings?.default_method ?? 'markup';
  const r = rate ?? new Decimal(settings?.default_rate ?? '100').toDecimalPlaces(0).toString();
  const max = m === 'markup' ? 300 : 95;
  const pct = Math.min(100, (Number(r) / max) * 100);

  const res = useMemo(
    () => tentarCalcularPreco({ custo: cost || 0, custoAdicional: extra || 0, metodo: m, taxa: r || 0, quantidade: qty || 0 }),
    [cost, extra, m, r, qty],
  );

  const rows: [string, string][] = res.ok
    ? [
        ['Custo unitário', formatBRL(res.r.custoUnitario)],
        ['Lucro por peça', formatBRL(res.r.lucroUnitario)],
        ['Margem de lucro (sobre a venda)', formatPct(res.r.margemReal)],
        [`Custo total (${res.r.quantidade.toString()} ${res.r.quantidade.eq(1) ? 'peça' : 'peças'})`, formatBRL(res.r.custoTotal)],
        [`Venda total (${res.r.quantidade.toString()} ${res.r.quantidade.eq(1) ? 'peça' : 'peças'})`, formatBRL(res.r.precoTotal)],
        ['Lucro total', formatBRL(res.r.lucroTotal)],
      ]
    : [];

  return (
    <section className={`${panel} flex w-full flex-col`}>
      <PanelTitle icon={<Calculator size={22} strokeWidth={1.6} />}>Calculadora de Precificação</PanelTitle>
      <div className="mt-2 space-y-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">Custo dos materiais (por peça) <Help text="Soma dos materiais usados em uma peça" /></span>
          <div className="w-32 shrink-0"><NumInput value={cost} onChange={setCost} prefix="R$" placeholder="0,00" /></div>
        </label>
        <label className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[13px] leading-tight text-ink/80">
            <span>Custo adicional<br />(embalagem, mão de obra etc.)</span>
            <Help text="Custos fixos por peça além dos materiais" />
          </span>
          <div className="w-32 shrink-0"><NumInput value={extra} onChange={setExtra} prefix="R$" placeholder="0,00" /></div>
        </label>
        <label className="flex items-center justify-between gap-3">
          <span className="font-medium">Quantidade</span>
          <div className="w-32 shrink-0"><NumInput value={qty} onChange={setQty} /></div>
        </label>
        <fieldset className="pt-1">
          <legend className="mb-2 font-medium">Método de cálculo</legend>
          {(['markup', 'margem'] as const).map((k) => (
            <label key={k} className="mb-1.5 flex cursor-pointer items-center gap-3">
              <input type="radio" name="dash-metodo" className="size-4 accent-gold-500" checked={m === k} onChange={() => setMethod(k)} />
              {k === 'markup' ? 'Markup (lucro sobre o custo)' : 'Margem (sobre o preço de venda)'}
              <Help text={k === 'markup' ? 'Preço = custo × (1 + markup)' : 'Preço = custo ÷ (1 − margem)'} />
            </label>
          ))}
        </fieldset>
        <div className="pt-1">
          <div className="flex items-center justify-between">
            <span className="font-medium">{m === 'markup' ? 'Markup (lucro sobre o custo)' : 'Margem (sobre o preço de venda)'}</span>
            <span className="rounded bg-[#fadda7] px-2 py-0.5 text-sm font-medium tabular-nums">{formatPct(r || 0, 0)}</span>
          </div>
          <input
            type="range" min={0} max={max} step={1} value={Math.min(Number(r) || 0, max)}
            onChange={(e) => setRate(e.target.value)}
            aria-label="Taxa de lucro"
            className="mt-4 h-1.5 w-full cursor-pointer appearance-none rounded-full accent-gold-500"
            style={{ background: `linear-gradient(90deg, #d59a3b ${pct}%, #e6e0e2 ${pct}%)` }}
          />
          <div className="mt-1 flex justify-between text-xs text-ink/70"><span>0%</span><span>{max}%</span></div>
        </div>
      </div>

      <div className="mt-4 flex-1 rounded-lg bg-gradient-to-b from-[#fbf5ec] via-[#fbf1e4] to-[#f8ebd9] p-4 ring-1 ring-[#f0e1cd]/70">
        <div className="text-[16px] font-medium">Preço de venda por peça</div>
        {res.ok ? (
          <>
            <div className="mb-2 text-4xl font-bold tracking-tight text-[#0b6514] tabular-nums">{formatBRL(res.r.precoUnitario)}</div>
            <dl className="text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between border-t border-[#ecdcc9] py-1.5">
                  <dt>{k}</dt>
                  <dd className="font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="mt-2 text-sm text-bad">{res.erro}</p>
        )}
      </div>
    </section>
  );
}

export default function Dashboard() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/dashboard') });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/products/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });

  if (isLoading || !data) return <Spinner />;
  const c = data.cards;
  const profitPct = Number(c.product_stock_cost) > 0 ? new Decimal(c.potential_profit).div(c.product_stock_cost).mul(100) : null;
  const pie = data.cost_by_category.filter((r) => r.products > 0);
  const totalProducts = pie.reduce((a, r) => a + r.products, 0);
  const latest = data.latest ?? data.cost_vs_price.slice(0, 5);
  const bars = data.cost_vs_price.slice(0, 6).map((p) => ({ name: p.name, unit_cost: Number(p.unit_cost), sale_price: Number(p.sale_price) }));

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Visão geral da sua precificação e lucratividade" />

      {(Number(c.low_stock) > 0 || Number(c.pricing_errors) > 0) && (
        <div className="mb-4 flex flex-wrap gap-3">
          {Number(c.low_stock) > 0 && (
            <Link to="/estoque" className="flex items-center gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle size={16} /> {c.low_stock} item(ns) no estoque mínimo
            </Link>
          )}
          {Number(c.pricing_errors) > 0 && (
            <Link to="/precos" className="flex items-center gap-2 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle size={16} /> {c.pricing_errors} produto(s) com erro de precificação
            </Link>
          )}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Kpi icon={<Box size={36} strokeWidth={1.4} />} label={<>Produtos<br />cadastrados</>} value={String(c.products)} valueCls="text-3xl xl:text-[30px]" />
        <Kpi icon={<Layers size={36} strokeWidth={1.4} />} label={<>Materiais<br />cadastrados</>} value={String(c.materials)} valueCls="text-3xl xl:text-[30px]" />
        <Kpi icon={<ShoppingCart size={36} strokeWidth={1.4} />} label={<>Custo total<br />do estoque</>} value={formatBRL(c.stock_cost)} />
        <Kpi icon={<Tag size={36} strokeWidth={1.4} />} label={<>Valor estimado<br />de venda</>} value={formatBRL(c.stock_sale_value)}
          valueCls="-ml-2 inline-block rounded-lg bg-gradient-to-b from-[#ecf6df] to-[#e3f0d1] px-2 py-0.5 text-good" />
        <Kpi icon={<BarChart3 size={34} strokeWidth={2.2} />} label="Lucro potencial" value={formatBRL(c.potential_profit)} valueCls="text-good">
          {profitPct && (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#e7f3d7] px-3 py-0.5 text-sm font-semibold text-good tabular-nums" title="Lucro potencial sobre o custo do estoque de produtos">
              <ArrowUp size={14} strokeWidth={2.4} /> {formatPct(profitPct)}
            </span>
          )}
        </Kpi>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,456fr)_minmax(0,51fr)_minmax(0,395fr)_minmax(0,418fr)]">
        {/* Custo x preço */}
        <section className={`${panel} xl:col-span-2`}>
          <PanelTitle icon={<HandCoins size={22} strokeWidth={1.6} />}>Comparativo: Custo x Preço de Venda</PanelTitle>
          {bars.length ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={bars} margin={{ left: 0, right: 4, top: 4 }} barGap={2} barCategoryGap="28%">
                <CartesianGrid stroke="#efe6df" vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} tick={{ fill: '#2f1821', fontSize: 11 }}
                  tickFormatter={(v: string) => (v.length > 14 ? v.slice(0, 13) + '…' : v)} />
                <YAxis tickLine={false} axisLine={false} width={58} tick={{ fill: '#4a3138', fontSize: 12 }} tickFormatter={(v: number) => `R$ ${v.toLocaleString('pt-BR')}`} />
                <Tooltip formatter={(v) => formatBRL(Number(v))} cursor={{ fill: '#f7efe8' }} />
                <Legend verticalAlign="top" iconType="circle" iconSize={12} wrapperStyle={{ fontSize: 13, paddingBottom: 6 }} formatter={(v) => <span className="text-ink">{v}</span>} />
                <Bar dataKey="unit_cost" name="Custo" fill={COLORS.cost} radius={[3, 3, 0, 0]} maxBarSize={30} />
                <Bar dataKey="sale_price" name="Preço de Venda" fill={COLORS.sale} radius={[3, 3, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty>Sem produtos.</Empty>}
        </section>

        {/* Por categoria */}
        <section className={panel}>
          <PanelTitle icon={<Clock size={22} strokeWidth={1.6} />}>Produtos por Categoria</PanelTitle>
          {pie.length ? (
            <div className="flex items-center gap-4">
              <div className="relative size-[160px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pie} dataKey="products" nameKey="category" innerRadius={47} outerRadius={80} startAngle={90} endAngle={-270} stroke="#fdf9f5" strokeWidth={2} isAnimationActive={false}>
                      {pie.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-bold">{totalProducts}</span>
                  <span className="text-sm">produtos</span>
                </div>
              </div>
              <ul className="min-w-0 space-y-2 text-[13.5px]">
                {pie.map((r, i) => (
                  <li key={r.category} className="flex items-center gap-2.5">
                    <span className="size-3.5 shrink-0 rounded-full" style={{ background: PIE[i % PIE.length] }} />
                    <span className="truncate">{r.category} ({formatPct((r.products / totalProducts) * 100, 0)})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <Empty>Sem produtos.</Empty>}
        </section>

        <div className="xl:col-start-4 xl:row-start-1 xl:row-span-3 xl:flex">
          <QuickCalculator />
        </div>

        <div className="xl:col-span-1">
          <RankCard title="Produtos mais rentáveis" items={data.top_margin.slice(0, 3)} good />
        </div>
        <div className="xl:col-span-2">
          <RankCard title="Produtos com menor margem" items={data.bottom_margin.slice(0, 3)} good={false} />
        </div>

        {/* Últimos produtos */}
        <section className={`${panel} xl:col-span-3`}>
          <PanelTitle
            icon={<Layers size={22} strokeWidth={1.6} />}
            right={<Link to="/produtos/novo" className="btn-primary h-8 px-3 py-0"><Plus size={16} /> Novo Produto</Link>}
          >
            Últimos produtos cadastrados
          </PanelTitle>
          {latest.length ? (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Produto</th><th>Categoria</th><th className="text-right">Custo (R$)</th><th className="text-right">Preço de Venda (R$)</th>
                    <th className="text-right">Lucro (R$)</th><th className="text-center">Margem</th><th className="text-center">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link to={`/produtos/${p.id}`} className="flex items-center gap-3 hover:text-gold-700">
                          <Thumb src={p.photo_url} className="h-8 w-14" />
                          <span className="whitespace-nowrap">{p.name}</span>
                        </Link>
                      </td>
                      <td>{p.category ? <span className="rounded-md bg-[#fbe0c4] px-2.5 py-0.5 text-[13px]">{p.category}</span> : <span className="text-muted">—</span>}</td>
                      <td className="num">{formatBRL(p.unit_cost).replace('R$', '').trim()}</td>
                      <td className="num">{formatBRL(p.sale_price).replace('R$', '').trim()}</td>
                      <td className="num">{formatBRL(p.unit_profit).replace('R$', '').trim()}</td>
                      <td className="text-center font-semibold text-good tabular-nums">{formatPct(p.real_margin)}</td>
                      <td className="whitespace-nowrap text-center">
                        <Link to={`/produtos/${p.id}`} className="inline-flex p-1.5 text-ink hover:text-gold-700" aria-label={`Editar ${p.name}`}><Pencil size={18} strokeWidth={1.7} /></Link>
                        <button className="ml-2 inline-flex p-1.5 text-bad hover:opacity-70" aria-label={`Excluir ${p.name}`}
                          onClick={() => confirm(`Excluir ${p.name}?`) && del.mutate(p.id)}>
                          <Trash2 size={18} strokeWidth={1.7} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>Nenhum produto ainda. Clique em "Novo Produto" para montar a primeira peça.</Empty>}
        </section>
      </div>
    </>
  );
}
