import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, ArrowDownCircle, ArrowUpCircle, CalendarClock, Check, ChevronLeft, ChevronRight, Pencil, PiggyBank, Plus, RotateCcw,
  HandCoins, Search, ShoppingCart, Trash2, TrendingUp, Wallet,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, qs } from '../lib/api';
import type { Paginated } from '../lib/types';
import { formatBRL, formatPct } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Stat, Toggle, fieldError } from '../components/ui';
import { PanelTitle } from '../components/kit';

type Kind = 'receita' | 'despesa';
type Status = 'pago' | 'aberto' | 'atrasado';

export interface FinanceCategory { id: number; name: string; kind: Kind; color: string | null; entries_count?: number }
export interface FinanceEntry {
  id: number; kind: Kind; description: string; category_id: number | null; category: Pick<FinanceCategory, 'id' | 'name' | 'color'> | null;
  amount: string; due_date: string; paid_at: string | null; payment_method: string | null; contact: string | null; notes: string | null;
  series_id: string | null; installment: number | null; installments: number | null; order_id: number | null; sale_id?: number | null; source: 'manual' | 'pedido' | 'estoque' | 'venda'; status: Status;
}
interface Summary {
  period: { from: string; to: string };
  cards: {
    received: string; paid: string; result: string; margin: string | null; to_receive: string; to_pay: string; forecast: string; cash_balance: string;
    overdue_receive: string; overdue_pay: string; overdue_count: number; store_sales: string; store_orders: number;
    in_person_sales?: string; in_person_count?: number;
  };
  expenses_by_category: { id: number | null; name: string; total: string; count: number }[];
  income_by_category: { id: number | null; name: string; total: string; count: number }[];
  months: { month: string; receitas: string; despesas: string; saldo: string }[];
  upcoming: FinanceEntry[];
}
type EntryList = Paginated<FinanceEntry> & { totals: { receitas: string; despesas: string; recebido: string; pago: string } };

const PAYMENT_METHODS: Record<string, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão de crédito', debito: 'Cartão de débito', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro',
};
// Cores das séries (mesma paleta validada dos outros gráficos).
const COLOR = { receita: '#b07a1f', despesa: '#336ea8' };

const pad = (n: number) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: `${ym}-${pad(new Date(y, m, 0).getDate())}` };
};
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const monthLabel = (ym: string, short = false) => {
  const [y, m] = ym.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
  return short ? s.replace('.', '') : s.charAt(0).toUpperCase() + s.slice(1);
};
const day = (iso: string) => iso.split('-').reverse().join('/');
const brlShort = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString('pt-BR')}`);

const STATUS_BADGE: Record<Status, { tone: 'good' | 'warn' | 'bad'; label: (k: Kind) => string }> = {
  pago: { tone: 'good', label: (k) => (k === 'receita' ? 'Recebido' : 'Pago') },
  aberto: { tone: 'warn', label: () => 'Em aberto' },
  atrasado: { tone: 'bad', label: () => 'Atrasado' },
};

function useCategories() {
  return useQuery({ queryKey: ['finance-categories'], queryFn: () => api.get<FinanceCategory[]>('/finance/categories') });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => ['finance-summary', 'finance-entries', 'finance-categories'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

// ---------------------------------------------------------------- Modal de lançamento

function EntryModal({ entry, kind, onClose }: { entry?: FinanceEntry; kind: Kind; onClose: () => void }) {
  const invalidate = useInvalidate();
  const { data: cats } = useCategories();
  const [f, setF] = useState({
    kind: entry?.kind ?? kind,
    description: entry?.description ?? '',
    amount: entry?.amount ?? '',
    category_id: entry?.category_id ? String(entry.category_id) : '',
    due_date: entry?.due_date ?? todayISO(),
    is_paid: entry ? !!entry.paid_at : false,
    paid_at: entry?.paid_at ?? todayISO(),
    payment_method: entry?.payment_method ?? '',
    contact: entry?.contact ?? '',
    notes: entry?.notes ?? '',
    repeat_mode: '' as '' | 'mensal' | 'parcelas',
    repeat: '2',
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const receita = f.kind === 'receita';
  const save = useMutation({
    mutationFn: () => {
      const body = {
        kind: f.kind, description: f.description, amount: f.amount, category_id: f.category_id || null, due_date: f.due_date,
        paid_at: f.is_paid ? f.paid_at : null, payment_method: f.payment_method || null, contact: f.contact || null, notes: f.notes || null,
        ...(!entry && f.repeat_mode ? { repeat: Number(f.repeat), repeat_mode: f.repeat_mode } : {}),
      };
      return entry ? api.put(`/finance/entries/${entry.id}`, body) : api.post('/finance/entries', body);
    },
    onSuccess: () => { invalidate(); onClose(); },
  });
  const options = (cats ?? []).filter((c) => c.kind === f.kind);
  const n = Math.max(1, Number(f.repeat) || 1);

  return (
    <Modal open onClose={onClose} title={entry ? 'Editar lançamento' : receita ? 'Nova receita' : 'Nova despesa'}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {!entry && (
          <div className="inline-flex rounded-xl border border-sand-200 bg-white p-1 text-sm">
            {(['receita', 'despesa'] as const).map((k) => (
              <button type="button" key={k} onClick={() => set({ kind: k, category_id: '' })}
                className={`rounded-lg px-4 py-1.5 ${f.kind === k ? (k === 'receita' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800') : 'text-muted'}`}>
                {k === 'receita' ? 'Receita (entrada)' : 'Despesa (saída)'}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Descrição" className="sm:col-span-2" error={fieldError(save.error, 'description')}>
            <Input value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder={receita ? 'Ex.: Venda na feira' : 'Ex.: Conta de luz'} required autoFocus />
          </Field>
          <Field label={f.repeat_mode === 'parcelas' ? 'Valor total' : 'Valor'} error={fieldError(save.error, 'amount')}>
            <NumInput prefix="R$" value={f.amount} onChange={(v) => set({ amount: v })} required />
          </Field>
          <Field label="Categoria" error={fieldError(save.error, 'category_id')}>
            <Select value={f.category_id} onChange={(e) => set({ category_id: e.target.value })}>
              <option value="">Sem categoria</option>
              {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Vencimento" error={fieldError(save.error, 'due_date')}>
            <Input type="date" value={f.due_date} onChange={(e) => set({ due_date: e.target.value })} required />
          </Field>
          <Field label={receita ? 'Cliente (opcional)' : 'Fornecedor (opcional)'}>
            <Input value={f.contact} onChange={(e) => set({ contact: e.target.value })} />
          </Field>
          <div className="sm:col-span-2 rounded-xl border border-sand-100 bg-white/60 p-3">
            <Toggle checked={f.is_paid} onChange={(v) => set({ is_paid: v })} label={receita ? 'Já recebi' : 'Já paguei'} />
            {f.is_paid && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label={receita ? 'Recebido em' : 'Pago em'}><Input type="date" value={f.paid_at} onChange={(e) => set({ paid_at: e.target.value })} required /></Field>
                <Field label="Forma de pagamento">
                  <Select value={f.payment_method} onChange={(e) => set({ payment_method: e.target.value })}>
                    <option value="">—</option>
                    {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </Field>
              </div>
            )}
          </div>
          {!entry && (
            <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
              <Field label="Repetir">
                <Select value={f.repeat_mode} onChange={(e) => set({ repeat_mode: e.target.value as typeof f.repeat_mode })}>
                  <option value="">Não repetir</option>
                  <option value="mensal">Todo mês (mesmo valor)</option>
                  <option value="parcelas">Parcelar (divide o valor)</option>
                </Select>
              </Field>
              {f.repeat_mode && (
                <Field label={f.repeat_mode === 'parcelas' ? 'Número de parcelas' : 'Quantos meses'} hint={f.repeat_mode === 'parcelas' && f.amount ? `${n}× de ${formatBRL(Number(f.amount) / n)}` : 'Máximo de 36'}>
                  <Input type="number" min={2} max={36} value={f.repeat} onChange={(e) => set({ repeat: e.target.value })} required />
                </Field>
              )}
            </div>
          )}
          <Field label="Observação" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={save.isPending}>Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Ações de linha

function useEntryActions() {
  const invalidate = useInvalidate();
  const pay = useMutation({ mutationFn: (e: FinanceEntry) => api.post(`/finance/entries/${e.id}/pay`, {}), onSuccess: invalidate });
  const unpay = useMutation({ mutationFn: (e: FinanceEntry) => api.post(`/finance/entries/${e.id}/unpay`), onSuccess: invalidate });
  const remove = useMutation({
    mutationFn: ({ e, series }: { e: FinanceEntry; series: boolean }) => api.del(`/finance/entries/${e.id}${series ? '?series=1' : ''}`),
    onSuccess: invalidate,
  });
  const askRemove = (e: FinanceEntry) => {
    if (!window.confirm(`Excluir "${e.description}"?`)) return;
    const series = !!e.series_id && window.confirm('Este lançamento se repete. Excluir também os próximos que ainda estão em aberto?\n\nOK = excluir os próximos também · Cancelar = só este');
    remove.mutate({ e, series });
  };
  return { pay, unpay, askRemove, error: pay.error ?? unpay.error ?? remove.error };
}

function Amount({ e }: { e: FinanceEntry }) {
  const r = e.kind === 'receita';
  return <span className={`whitespace-nowrap font-semibold tabular-nums ${r ? 'text-good' : 'text-bad'}`}>{r ? '+' : '−'} {formatBRL(e.amount)}</span>;
}

// ---------------------------------------------------------------- Resumo

function MonthsChart({ data }: { data: Summary['months'] }) {
  const rows = data.map((m) => ({ name: monthLabel(m.month, true), receitas: Number(m.receitas), despesas: Number(m.despesas) }));
  const axis = { stroke: '#a89e92', fontSize: 11, tickLine: false, axisLine: false } as const;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={rows} margin={{ left: 0, right: 8 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid stroke="#f0e9de" vertical={false} />
        <XAxis dataKey="name" {...axis} interval={0} tick={{ fill: '#2f2a24', fontSize: 11 }} />
        <YAxis {...axis} tickFormatter={brlShort} width={84} />
        <Tooltip formatter={(v) => formatBRL(Number(v))} cursor={{ fill: '#f7f1e8' }} contentStyle={{ borderRadius: 8, borderColor: '#efe3da', fontSize: 12 }} />
        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#2f2a24' }} />
        <Bar dataKey="receitas" name="Entradas" fill={COLOR.receita} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey="despesas" name="Saídas" fill={COLOR.despesa} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function CategoryBars({ rows, kind }: { rows: Summary['expenses_by_category']; kind: Kind }) {
  if (!rows.length) return <Empty>{kind === 'despesa' ? 'Nenhuma despesa paga neste mês.' : 'Nenhuma receita recebida neste mês.'}</Empty>;
  const max = Math.max(...rows.map((r) => Number(r.total)));
  const total = rows.reduce((a, r) => a + Number(r.total), 0);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.id ?? 'none'}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="truncate">{r.name}</span>
            <span className="whitespace-nowrap tabular-nums"><b>{formatBRL(r.total)}</b> <span className="text-muted">· {formatPct((Number(r.total) / total) * 100, 0)}</span></span>
          </div>
          <div className="h-2 rounded-full bg-sand-50">
            <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (Number(r.total) / max) * 100)}%`, background: COLOR[kind] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** De onde vieram as vendas recebidas: pedidos da loja e vendas presenciais. */
function salesHint(c: Summary['cards']) {
  const parts = [];
  if (c.store_orders) parts.push(`${formatBRL(c.store_sales)} de ${c.store_orders} ${c.store_orders === 1 ? 'pedido' : 'pedidos'} da loja`);
  if (c.in_person_count) parts.push(`${formatBRL(c.in_person_sales)} de ${c.in_person_count} ${c.in_person_count === 1 ? 'venda presencial' : 'vendas presenciais'}`);
  return parts.length ? parts.join(' · ') : 'Pedidos da loja e vendas presenciais entram sozinhos';
}

function SummaryTab({ month, onOverdue }: { month: string; onOverdue: () => void }) {
  const range = monthRange(month);
  const { data, isLoading } = useQuery({ queryKey: ['finance-summary', range], queryFn: () => api.get<Summary>(`/finance/summary${qs(range)}`) });
  const actions = useEntryActions();
  if (isLoading || !data) return <Spinner />;
  const c = data.cards;
  const result = Number(c.result);
  return (
    <div className="space-y-4">
      {c.overdue_count > 0 && (
        <button onClick={onOverdue} className="flex w-full items-center gap-3 rounded-2xl border border-red-100 bg-red-50 p-4 text-left text-sm text-red-900 hover:bg-red-100/60">
          <AlertTriangle size={18} className="shrink-0" />
          <span className="flex-1">
            <b>{c.overdue_count} {c.overdue_count === 1 ? 'conta atrasada' : 'contas atrasadas'}</b>
            {Number(c.overdue_pay) > 0 && <> · a pagar {formatBRL(c.overdue_pay)}</>}
            {Number(c.overdue_receive) > 0 && <> · a receber {formatBRL(c.overdue_receive)}</>}
          </span>
          <span className="font-medium underline">Ver</span>
        </button>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Entradas recebidas" value={formatBRL(c.received)} tone="good" hint={salesHint(c)} />
        <Stat label="Saídas pagas" value={formatBRL(c.paid)} tone="bad" />
        <Stat label="Lucro do mês" value={formatBRL(c.result)} tone={result >= 0 ? 'gold' : 'bad'} hint={c.margin !== null ? `Margem de ${formatPct(c.margin)} sobre as entradas` : 'Entradas − saídas já realizadas'} />
        <Stat label="Saldo em caixa" value={formatBRL(c.cash_balance)} hint="Tudo que entrou menos tudo que saiu, até o fim do mês" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Ainda a receber no mês" value={formatBRL(c.to_receive)} />
        <Stat label="Ainda a pagar no mês" value={formatBRL(c.to_pay)} />
        <Stat label="Previsão de fechamento" value={formatBRL(c.forecast)} tone={Number(c.forecast) >= 0 ? 'default' : 'bad'} hint="Lucro do mês se tudo em aberto for pago e recebido" />
      </div>

      <section className="card p-4 sm:p-5">
        <PanelTitle icon={<TrendingUp size={22} strokeWidth={1.7} />} subtitle="Entradas e saídas realizadas nos últimos 12 meses">Fluxo de caixa</PanelTitle>
        <MonthsChart data={data.months} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Para onde foi o dinheiro" description="Saídas pagas no mês, por categoria"><CategoryBars rows={data.expenses_by_category} kind="despesa" /></Card>
        <Card title="De onde veio o dinheiro" description="Entradas recebidas no mês, por categoria"><CategoryBars rows={data.income_by_category} kind="receita" /></Card>
      </div>

      <section className="card p-4 sm:p-5">
        <PanelTitle icon={<CalendarClock size={22} strokeWidth={1.7} />} subtitle="Contas em aberto que vencem nos próximos 7 dias">Próximos vencimentos</PanelTitle>
        {actions.error && <ErrorBox error={actions.error} />}
        {!data.upcoming.length ? <Empty>Nada vencendo nos próximos dias.</Empty> : (
          <ul className="divide-y divide-sand-100">
            {data.upcoming.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-20 text-sm text-muted">{day(e.due_date)}</span>
                <span className="order-first basis-full sm:order-none sm:basis-auto min-w-0 sm:flex-1 sm:truncate">{e.description}{e.category && <span className="text-xs text-muted"> · {e.category.name}</span>}</span>
                <span className="ml-auto sm:ml-0"><Amount e={e} /></span>
                <button className="btn-outline px-3 py-1 text-xs" onClick={() => actions.pay.mutate(e)}>
                  <Check size={14} /> {e.kind === 'receita' ? 'Recebi' : 'Paguei'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Lançamentos

function EntriesTab({ month, status, setStatus, onEdit }: { month: string; status: string; setStatus: (s: string) => void; onEdit: (e: FinanceEntry) => void }) {
  const { data: cats } = useCategories();
  const [kind, setKind] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const params = { ...monthRange(month), kind, status, category_id: category, search, page };
  const { data, isLoading } = useQuery({
    queryKey: ['finance-entries', params],
    queryFn: () => api.get<EntryList>(`/finance/entries${qs(params)}`),
    placeholderData: (p) => p,
  });
  const actions = useEntryActions();
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  return (
    <Card>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={kind} onChange={(e) => reset(setKind)(e.target.value)}>
          <option value="">Receitas e despesas</option><option value="receita">Só receitas</option><option value="despesa">Só despesas</option>
        </Select>
        <Select value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
          <option value="">Todas as situações</option><option value="pago">Pagas / recebidas</option><option value="aberto">Em aberto</option><option value="atrasado">Atrasadas (todos os meses)</option>
        </Select>
        <Select value={category} onChange={(e) => reset(setCategory)(e.target.value)}>
          <option value="">Todas as categorias</option>
          <option value="none">Sem categoria</option>
          {(cats ?? []).filter((c) => !kind || c.kind === kind).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind === 'receita' ? 'receita' : 'despesa'})</option>)}
        </Select>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Buscar" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
        </div>
      </div>
      {actions.error && <div className="mb-3"><ErrorBox error={actions.error} /></div>}
      {isLoading ? <Spinner /> : !data?.data.length ? <Empty>Nenhum lançamento encontrado. Use "Nova receita" ou "Nova despesa" para começar.</Empty> : (<>
        <div className="overflow-x-auto">
          <table className="table min-w-[760px]">
            <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {data.data.map((e) => {
                const auto = e.source === 'pedido';
                const fromSale = e.source === 'venda';
                return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">
                      {day(e.paid_at ?? e.due_date)}
                      {e.paid_at && e.paid_at !== e.due_date && <div className="text-xs text-muted">venc. {day(e.due_date)}</div>}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 font-medium">
                        {e.kind === 'receita' ? <ArrowUpCircle size={15} className="shrink-0 text-good" /> : <ArrowDownCircle size={15} className="shrink-0 text-bad" />}
                        {e.description}
                      </div>
                      <div className="text-xs text-muted">
                        {[e.contact, e.payment_method && PAYMENT_METHODS[e.payment_method], e.installments && !e.description.includes('/') ? `${e.installment}/${e.installments}` : null, e.notes].filter(Boolean).join(' · ')}
                        {auto && <span className="ml-1 inline-flex items-center gap-1"><ShoppingCart size={12} /> automático do pedido</span>}
                        {e.source === 'estoque' && <span className="ml-1">· da entrada no estoque</span>}
                        {fromSale && <Link to="/vendas" className="ml-1 inline-flex items-center gap-1 underline-offset-2 hover:underline"><HandCoins size={12} /> venda presencial</Link>}
                      </div>
                    </td>
                    <td className="text-muted">{e.category?.name ?? '—'}</td>
                    <td className="num"><Amount e={e} /></td>
                    <td><Badge tone={STATUS_BADGE[e.status].tone}>{STATUS_BADGE[e.status].label(e.kind)}</Badge></td>
                    <td className="whitespace-nowrap text-right">
                      {!auto && (<>
                        {e.paid_at ? (
                          <button className="btn-ghost p-1.5" title="Voltar para em aberto" onClick={() => actions.unpay.mutate(e)}><RotateCcw size={15} /></button>
                        ) : (
                          <button className="btn-outline px-2.5 py-1 text-xs" onClick={() => actions.pay.mutate(e)}><Check size={14} /> {e.kind === 'receita' ? 'Recebi' : 'Paguei'}</button>
                        )}
                        {!fromSale && (<>
                          <button className="btn-ghost p-1.5" title="Editar" onClick={() => onEdit(e)}><Pencil size={15} /></button>
                          <button className="btn-danger p-1.5" title="Excluir" onClick={() => actions.askRemove(e)}><Trash2 size={15} /></button>
                        </>)}
                      </>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <span>Receitas: <b className="text-good">{formatBRL(data.totals.receitas)}</b> <span className="text-muted">({formatBRL(data.totals.recebido)} recebido)</span></span>
            <span>Despesas: <b className="text-bad">{formatBRL(data.totals.despesas)}</b> <span className="text-muted">({formatBRL(data.totals.pago)} pago)</span></span>
          </div>
          {data.last_page > 1 && (
            <div className="flex items-center gap-2">
              <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
              <span className="text-muted">{page} de {data.last_page}</span>
              <button className="btn-outline" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>Próxima</button>
            </div>
          )}
        </div>
      </>)}
    </Card>
  );
}

// ---------------------------------------------------------------- Categorias

function CategoryColumn({ kind, cats }: { kind: Kind; cats: FinanceCategory[] }) {
  const invalidate = useInvalidate();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const add = useMutation({ mutationFn: () => api.post('/finance/categories', { name, kind }), onSuccess: () => { setName(''); invalidate(); } });
  const rename = useMutation({ mutationFn: (c: { id: number; name: string }) => api.put(`/finance/categories/${c.id}`, { name: c.name }), onSuccess: () => { setEditing(null); invalidate(); } });
  const remove = useMutation({ mutationFn: (id: number) => api.del(`/finance/categories/${id}`), onSuccess: invalidate });
  return (
    <Card title={kind === 'receita' ? 'Categorias de receita' : 'Categorias de despesa'}>
      <ul className="mb-3 divide-y divide-sand-100">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-1.5">
            {editing?.id === c.id ? (
              <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); rename.mutate(editing); }}>
                <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
                <button className="btn-primary px-3">Salvar</button>
                <button type="button" className="btn-ghost px-3" onClick={() => setEditing(null)}>Cancelar</button>
              </form>
            ) : (<>
              <span className="flex-1">{c.name}</span>
              <span className="text-xs text-muted">{c.entries_count ? `${c.entries_count} lanç.` : ''}</span>
              <button className="btn-ghost p-1.5" title="Renomear" onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil size={14} /></button>
              <button className="btn-danger p-1.5" title="Excluir" onClick={() => {
                if (window.confirm(c.entries_count ? `Excluir "${c.name}"? Os ${c.entries_count} lançamentos dela ficam sem categoria.` : `Excluir "${c.name}"?`)) remove.mutate(c.id);
              }}><Trash2 size={14} /></button>
            </>)}
          </li>
        ))}
      </ul>
      {(add.error || rename.error) && <div className="mb-2"><ErrorBox error={add.error ?? rename.error} /></div>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Input placeholder="Nova categoria" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn-outline whitespace-nowrap" disabled={add.isPending}><Plus size={15} /> Adicionar</button>
      </form>
    </Card>
  );
}

function CategoriesTab() {
  const { data, isLoading } = useCategories();
  if (isLoading || !data) return <Spinner />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <CategoryColumn kind="receita" cats={data.filter((c) => c.kind === 'receita')} />
      <CategoryColumn kind="despesa" cats={data.filter((c) => c.kind === 'despesa')} />
    </div>
  );
}

// ---------------------------------------------------------------- Página

export default function Finance() {
  const [tab, setTab] = useState<'resumo' | 'lancamentos' | 'categorias'>('resumo');
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState<{ kind: Kind; entry?: FinanceEntry } | null>(null);
  const isCurrent = useMemo(() => month === todayISO().slice(0, 7), [month]);

  return (
    <>
      <PageHeader title="Financeiro" subtitle="Contas a pagar e a receber, fluxo de caixa e lucro do mês"
        actions={<>
          <button className="btn-outline" onClick={() => setModal({ kind: 'despesa' })}><Wallet size={16} /> Nova despesa</button>
          <button className="btn-primary" onClick={() => setModal({ kind: 'receita' })}><PiggyBank size={16} /> Nova receita</button>
        </>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-sand-200 bg-white p-1 text-sm">
          {([['resumo', 'Resumo'], ['lancamentos', 'Lançamentos'], ['categorias', 'Categorias']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? 'bg-gold-300/25 text-gold-700' : 'text-muted'}`}>{l}</button>
          ))}
        </div>
        {tab !== 'categorias' && (
          <div className="flex items-center gap-1 rounded-xl border border-sand-200 bg-white p-1 text-sm">
            <button className="btn-ghost p-1.5" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
            <span className="min-w-36 text-center font-semibold">{monthLabel(month)}</span>
            <button className="btn-ghost p-1.5" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={18} /></button>
            {!isCurrent && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setMonth(todayISO().slice(0, 7))}>Hoje</button>}
          </div>
        )}
      </div>

      {tab === 'resumo' && <SummaryTab month={month} onOverdue={() => { setStatus('atrasado'); setTab('lancamentos'); }} />}
      {tab === 'lancamentos' && <EntriesTab month={month} status={status} setStatus={setStatus} onEdit={(e) => setModal({ kind: e.kind, entry: e })} />}
      {tab === 'categorias' && <CategoriesTab />}

      {modal && <EntryModal kind={modal.kind} entry={modal.entry} onClose={() => setModal(null)} />}
    </>
  );
}
