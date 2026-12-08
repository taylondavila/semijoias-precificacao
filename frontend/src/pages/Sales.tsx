import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Ban, Check, ChevronLeft, ChevronRight, Coins, HandCoins, MapPin, Minus, Package, Plus, Receipt, Search, Trash2, TrendingUp, Wallet, X,
} from 'lucide-react';
import { api, qs } from '../lib/api';
import type { Paginated } from '../lib/types';
import { D, formatBRL, round2 } from '../lib/pricing';
import { Badge, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, fieldError } from '../components/ui';
import { Kpi, PanelTitle, Thumb } from '../components/kit';

// ---------------------------------------------------------------- Tipos

interface SaleEntry { id: number; amount: string; due_date: string; paid_at: string | null; installment: number | null; installments: number | null; status: 'pago' | 'aberto' | 'atrasado' }
interface SaleItem { id: number; product_id: number | null; name: string; sku: string | null; quantity: number; unit_price: string; unit_cost: string; total: string; stock_deducted_qty: number; produced_qty?: number; photo_url?: string | null }
export interface Sale {
  id: number; number: number; code: string; sold_at: string; status: 'concluida' | 'cancelada'; customer_name: string | null; customer_phone: string | null;
  place: string | null; subtotal: string; discount: string; total: string; cost_total: string; payment_method: string; payment_status: 'recebido' | 'a_receber';
  installments: number; notes: string | null; cancelled_at: string | null; items_count?: number; pieces?: string | number;
  items?: SaleItem[]; entries?: SaleEntry[]; profit?: string; received?: string;
}
type SaleList = Paginated<Sale> & { totals: { count: number; pieces: number; total: string; discount: string; profit: string; average: string; to_receive: string } };

const PAYMENT_METHODS: Record<string, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão de crédito', debito: 'Cartão de débito', transferencia: 'Transferência', boleto: 'Boleto', outro: 'Outro',
};

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => iso(new Date());
const nextMonthISO = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return iso(d); };
const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: `${ym}-${pad(new Date(y, m, 0).getDate())}` };
};
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const day = (s: string) => s.slice(0, 10).split('-').reverse().join('/');
const phone = (d: string) => d.replace(/\D/g, '').replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

function useInvalidate() {
  const qc = useQueryClient();
  return () => ['sales', 'sale', 'products', 'stock', 'movements', 'dashboard', 'finance-summary', 'finance-entries'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

/** Situação da venda: recebida, a receber (com parcelas pagas) ou cancelada. */
function SaleBadge({ s }: { s: Sale }) {
  if (s.status === 'cancelada') return <Badge>Cancelada</Badge>;
  if (s.payment_status === 'recebido') return <Badge tone="good">Recebido</Badge>;
  return <Badge tone="warn">A receber{s.installments > 1 ? ` · ${s.installments}×` : ''}</Badge>;
}

// ---------------------------------------------------------------- Nova venda

/** Peça para a tela de nova venda (saldo, reservas da loja e se dá para produzir na hora). */
interface CatalogItem { id: number; name: string; sku: string; type: string; photo_url: string | null; sale_price: string; stock_qty: string; stock_unit?: string; reserved: number; producible: boolean }
const free = (p: CatalogItem) => Math.max(0, Math.floor(Number(p.stock_qty)));

interface Line { key: number; product?: CatalogItem; name: string; quantity: number; unit_price: string; unit_cost: string }

function ProductPicker({ onPick }: { onPick: (p: CatalogItem) => void }) {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['products', 'venda'], queryFn: () => api.get<CatalogItem[]>('/sales/catalog') });
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    const all = data ?? [];
    const found = s ? all.filter((p) => p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s)) : all;
    // Com estoque primeiro.
    return [...found].sort((a, b) => Number(Number(b.stock_qty) > 0) - Number(Number(a.stock_qty) > 0)).slice(0, 40);
  }, [data, search]);
  return (
    <div>
      <div className="relative mb-2">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <Input className="pl-9" placeholder="Buscar peça por nome ou código" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="max-h-64 overflow-y-auto rounded-xl border border-sand-100 bg-white/70">
        {isLoading ? <Spinner /> : !list.length ? <div className="p-4 text-center text-sm text-muted">Nenhuma peça encontrada.</div> : (
          <ul className="divide-y divide-sand-100">
            {list.map((p) => {
              const stock = free(p);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sand-50">
                    <Thumb src={p.photo_url} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-muted">
                        {p.sku} · {stock ? `${stock} ${p.stock_unit ?? 'UN'} em estoque` : <span className="text-amber-700">sem estoque</span>}
                        {p.reserved > 0 && <span className="text-amber-700"> · {p.reserved} reservada{p.reserved > 1 ? 's' : ''} na loja</span>}
                      </span>
                    </span>
                    <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{formatBRL(p.sale_price)}</span>
                    <Plus size={16} className="shrink-0 text-gold-600" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function NewSaleModal({ onClose, onCreated }: { onClose: () => void; onCreated: (s: Sale) => void }) {
  const invalidate = useInvalidate();
  const [lines, setLines] = useState<Line[]>([]);
  const [seq, setSeq] = useState(1);
  const [f, setF] = useState({
    sold_at: todayISO(), customer_name: '', customer_phone: '', place: '', notes: '', discount: '',
    payment_method: 'pix', payment_status: 'recebido' as 'recebido' | 'a_receber', installments: '1', first_due_date: nextMonthISO(),
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));

  const addProduct = (p: CatalogItem) => {
    const existing = lines.find((l) => l.product?.id === p.id);
    if (existing) return setLines(lines.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l)));
    setLines([...lines, { key: seq, product: p, name: p.name, quantity: 1, unit_price: String(p.sale_price ?? '0'), unit_cost: '' }]);
    setSeq(seq + 1);
  };
  const addFree = () => { setLines([...lines, { key: seq, name: '', quantity: 1, unit_price: '', unit_cost: '' }]); setSeq(seq + 1); };
  const update = (key: number, p: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const remove = (key: number) => setLines(lines.filter((l) => l.key !== key));

  const subtotal = lines.reduce((a, l) => a.plus(D(l.unit_price || 0).times(l.quantity || 0)), D(0));
  const discount = D(f.discount || 0);
  const total = round2(subtotal.minus(discount));
  const later = f.payment_status === 'a_receber';
  const n = Math.max(1, Number(f.installments) || 1);
  const shortages = lines.filter((l) => l.product && !l.product.producible && l.quantity > free(l.product));

  const save = useMutation({
    mutationFn: () => api.post<Sale>('/sales', {
      sold_at: f.sold_at,
      items: lines.map((l) => ({
        product_id: l.product?.id ?? null, name: l.product ? null : l.name, quantity: l.quantity, unit_price: l.unit_price || 0,
        ...(!l.product && l.unit_cost ? { unit_cost: l.unit_cost } : {}),
      })),
      discount: f.discount || 0, payment_method: f.payment_method, payment_status: f.payment_status,
      installments: later ? n : 1, first_due_date: later ? f.first_due_date : null,
      customer_name: f.customer_name || null, customer_phone: f.customer_phone || null, place: f.place || null, notes: f.notes || null,
    }),
    onSuccess: (s) => { invalidate(); onCreated(s); },
  });

  return (
    <Modal open onClose={onClose} title="Nova venda presencial" wide>
      <form className="grid gap-5 lg:grid-cols-[1fr_340px]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="min-w-0 space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="label mb-0">Peças vendidas</span>
              <button type="button" className="btn-ghost px-2 py-1 text-sm" onClick={addFree}><Plus size={15} /> Peça sem cadastro</button>
            </div>
            <ProductPicker onPick={addProduct} />
          </div>

          {!lines.length ? (
            <Empty>Toque nas peças acima para adicionar à venda.</Empty>
          ) : (
            <ul className="space-y-2">
              {lines.map((l) => {
                const stock = l.product ? free(l.product) : null;
                const reserved = l.product?.reserved ?? 0;
                return (
                  <li key={l.key} className="rounded-xl border border-sand-100 bg-white/70 p-3">
                    <div className="flex items-start gap-3">
                      {l.product ? <Thumb src={l.product.photo_url} className="size-11" /> : <span className="grid size-11 shrink-0 place-items-center rounded-md bg-[#f6eee8] text-gold-400"><Package size={18} /></span>}
                      <div className="min-w-0 flex-1">
                        {l.product ? (
                          <>
                            <div className="truncate font-medium">{l.product.name}</div>
                            <div className="text-xs text-muted">{l.product.sku} · {stock} {l.product.stock_unit ?? 'UN'} em estoque</div>
                          </>
                        ) : (
                          <Input placeholder="Nome da peça" value={l.name} onChange={(e) => update(l.key, { name: e.target.value })} required className="py-1.5" />
                        )}
                      </div>
                      <button type="button" className="btn-danger p-1.5" title="Tirar da venda" onClick={() => remove(l.key)}><X size={16} /></button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      <div>
                        <span className="mb-1 block text-xs text-muted">Quantidade</span>
                        <div className="inline-flex items-center rounded-md border border-[#ddd3ce] bg-white">
                          <button type="button" className="px-2.5 py-2 text-gold-700 disabled:opacity-40" disabled={l.quantity <= 1} onClick={() => update(l.key, { quantity: l.quantity - 1 })} aria-label="Menos"><Minus size={14} /></button>
                          <input inputMode="numeric" className="w-12 border-x border-[#ddd3ce] py-1.5 text-center tabular-nums outline-none" value={l.quantity}
                            onChange={(e) => update(l.key, { quantity: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} />
                          <button type="button" className="px-2.5 py-2 text-gold-700" onClick={() => update(l.key, { quantity: l.quantity + 1 })} aria-label="Mais"><Plus size={14} /></button>
                        </div>
                      </div>
                      <div className="w-32">
                        <span className="mb-1 block text-xs text-muted">Preço unitário</span>
                        <NumInput prefix="R$" value={l.unit_price} onChange={(v) => update(l.key, { unit_price: v })} required className="py-1.5" />
                      </div>
                      {!l.product && (
                        <div className="w-32">
                          <span className="mb-1 block text-xs text-muted">Custo (opcional)</span>
                          <NumInput prefix="R$" value={l.unit_cost} onChange={(v) => update(l.key, { unit_cost: v })} className="py-1.5" />
                        </div>
                      )}
                      <div className="ml-auto text-right">
                        <span className="block text-xs text-muted">Total</span>
                        <span className="font-semibold tabular-nums">{formatBRL(D(l.unit_price || 0).times(l.quantity))}</span>
                      </div>
                    </div>
                    {stock !== null && l.quantity > stock && (
                      <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
                        <AlertTriangle size={13} className="mt-px shrink-0" />
                        {l.product?.producible
                          ? `${stock ? `Só ${stock} pronta${stock > 1 ? 's' : ''}: ` : 'Sem peça pronta: '}${l.quantity - stock} será${l.quantity - stock > 1 ? 'ão' : ''} produzida${l.quantity - stock > 1 ? 's' : ''} na hora, baixando os materiais da montagem (se faltar material, baixa só o que estiver pronto).`
                          : stock ? `Só ${stock} ${l.product?.stock_unit ?? 'UN'} no estoque: a venda baixa ${stock} e o resto fica sem baixa.` : 'Sem estoque cadastrado: a venda é registrada sem baixar o estoque.'}
                      </div>
                    )}
                    {stock !== null && reserved > 0 && l.quantity > stock - reserved && l.quantity <= stock && (
                      <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
                        <AlertTriangle size={13} className="mt-px shrink-0" />
                        {reserved} {reserved > 1 ? 'peças estão reservadas' : 'peça está reservada'} para pedido da loja aguardando pagamento. Se vender aqui, o pedido online pode ficar sem peça.
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-sand-100 bg-white/70 p-4">
            <div className="flex justify-between text-sm"><span>Peças</span><span className="tabular-nums">{formatBRL(subtotal)}</span></div>
            <div className="mt-2 flex items-center justify-between gap-3 text-sm">
              <span>Desconto</span>
              <div className="w-32"><NumInput prefix="R$" value={f.discount} onChange={(v) => set({ discount: v })} className="py-1.5" /></div>
            </div>
            {fieldError(save.error, 'discount') && <div className="mt-1 text-xs text-red-700">{fieldError(save.error, 'discount')}</div>}
            <div className="mt-3 flex items-baseline justify-between border-t border-sand-100 pt-3">
              <span className="font-semibold">Total</span>
              <span className={`text-2xl font-bold tabular-nums ${total.isNegative() ? 'text-bad' : 'text-gold-600'}`}>{formatBRL(total)}</span>
            </div>
          </div>

          <Field label="Forma de pagamento">
            <Select value={f.payment_method} onChange={(e) => set({ payment_method: e.target.value })}>
              {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 rounded-xl border border-sand-200 bg-white p-1 text-sm">
            {([['recebido', 'Recebi agora'], ['a_receber', 'Vai pagar depois']] as const).map(([k, label]) => (
              <button type="button" key={k} onClick={() => set({ payment_status: k })}
                className={`rounded-lg px-3 py-1.5 ${f.payment_status === k ? (k === 'recebido' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900') : 'text-muted'}`}>
                {label}
              </button>
            ))}
          </div>
          {later && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Parcelas" hint={n > 1 && total.isPositive() ? `${n}× de ${formatBRL(total.div(n))}` : undefined}>
                <Select value={f.installments} onChange={(e) => set({ installments: e.target.value })}>
                  {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}×</option>)}
                </Select>
              </Field>
              <Field label={n > 1 ? '1º vencimento' : 'Vencimento'} error={fieldError(save.error, 'first_due_date')}>
                <Input type="date" value={f.first_due_date} onChange={(e) => set({ first_due_date: e.target.value })} required />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Data da venda" error={fieldError(save.error, 'sold_at')}>
              <Input type="date" value={f.sold_at} onChange={(e) => set({ sold_at: e.target.value })} required />
            </Field>
            <Field label="Onde vendeu">
              <Input value={f.place} onChange={(e) => set({ place: e.target.value })} placeholder="Ex.: Feira" />
            </Field>
          </div>
          <Field label={later ? 'Cliente' : 'Cliente (opcional)'} error={fieldError(save.error, 'customer_name')}>
            <Input value={f.customer_name} onChange={(e) => set({ customer_name: e.target.value })} required={later} />
          </Field>
          <Field label="WhatsApp (opcional)">
            <Input inputMode="tel" value={f.customer_phone} onChange={(e) => set({ customer_phone: e.target.value })} placeholder="(31) 99999-0000" />
          </Field>
          <Field label="Observação">
            <Input value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
          </Field>

          {shortages.length > 0 && <p className="text-xs text-muted">Peças sem estoque suficiente são vendidas mesmo assim; só a quantidade disponível sai do estoque. Dê entrada no Estoque para registrar as que faltam.</p>}
          {save.error && <ErrorBox error={save.error} />}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn-primary" disabled={save.isPending || !lines.length || total.isNegative()}><Check size={16} /> Registrar venda</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Detalhe da venda

function SaleModal({ id, onClose }: { id: number; onClose: () => void }) {
  const invalidate = useInvalidate();
  const { data: s } = useQuery({ queryKey: ['sale', id], queryFn: () => api.get<Sale>(`/sales/${id}`) });
  const cancel = useMutation({ mutationFn: () => api.post<Sale>(`/sales/${id}/cancel`), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: () => api.del(`/sales/${id}`), onSuccess: () => { invalidate(); onClose(); } });
  const pay = useMutation({ mutationFn: (e: SaleEntry) => api.post(`/finance/entries/${e.id}/pay`, {}), onSuccess: invalidate });
  const unpay = useMutation({ mutationFn: (e: SaleEntry) => api.post(`/finance/entries/${e.id}/unpay`), onSuccess: invalidate });
  const error = cancel.error ?? remove.error ?? pay.error ?? unpay.error;
  const wa = s?.customer_phone ? `https://wa.me/55${s.customer_phone.replace(/\D/g, '')}` : null;

  return (
    <Modal open onClose={onClose} title={s ? `Venda ${s.code}` : 'Venda'}>
      {!s ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <SaleBadge s={s} />
            <span className="text-muted">em {day(s.sold_at)}{s.place && <> · {s.place}</>}</span>
          </div>
          {(s.customer_name || s.customer_phone) && (
            <div>
              <div className="label">Cliente</div>
              <div className="font-medium">{s.customer_name ?? '—'}</div>
              {s.customer_phone && <div>{wa ? <a href={wa} target="_blank" rel="noreferrer" className="text-gold-700 underline">{phone(s.customer_phone)}</a> : phone(s.customer_phone)}</div>}
            </div>
          )}

          <div>
            <div className="label">Peças</div>
            <ul className="divide-y divide-sand-100 rounded-xl border border-sand-100 bg-white/60">
              {s.items?.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                  <Thumb src={i.photo_url} className="size-9" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{i.name}</div>
                    <div className="text-xs text-muted">
                      {i.quantity} × {formatBRL(i.unit_price)}{i.sku && <> · {i.sku}</>}
                      {i.product_id && s.status === 'concluida' && i.stock_deducted_qty < i.quantity && <> · {i.stock_deducted_qty ? `${i.stock_deducted_qty} baixada(s) do estoque` : 'sem baixa no estoque'}</>}
                      {!!i.produced_qty && s.status === 'concluida' && <> · {i.produced_qty} produzida(s) na hora</>}
                      {!i.product_id && <> · sem cadastro</>}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">{formatBRL(i.total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 space-y-1 px-1">
              {Number(s.discount) > 0 && <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatBRL(s.subtotal)}</span></div>}
              {Number(s.discount) > 0 && <div className="flex justify-between"><span>Desconto</span><span className="tabular-nums">− {formatBRL(s.discount)}</span></div>}
              <div className="flex justify-between text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatBRL(s.total)}</span></div>
              <div className="flex justify-between text-muted"><span>Lucro bruto (total − custo das peças)</span><span className="tabular-nums">{formatBRL(s.profit)}</span></div>
            </div>
          </div>

          <div>
            <div className="label">Pagamento · {PAYMENT_METHODS[s.payment_method] ?? s.payment_method}</div>
            {s.status === 'cancelada' ? (
              <p className="text-muted">Venda cancelada em {day(s.cancelled_at ?? '')}. O estoque foi devolvido e a receita saiu do Financeiro.</p>
            ) : !s.entries?.length ? (
              <p className="text-muted">Venda sem valor a receber.</p>
            ) : (
              <ul className="divide-y divide-sand-100">
                {s.entries.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="flex-1">{e.installments ? `Parcela ${e.installment}/${e.installments}` : 'Valor da venda'} <span className="text-muted">· {e.paid_at ? `recebido em ${day(e.paid_at)}` : `vence ${day(e.due_date)}`}</span></span>
                    <span className="font-semibold tabular-nums">{formatBRL(e.amount)}</span>
                    {e.paid_at ? (
                      <button className="btn-ghost px-2 py-1 text-xs" title="Voltar para a receber" onClick={() => unpay.mutate(e)}>Desfazer</button>
                    ) : (
                      <>
                        {e.status === 'atrasado' && <Badge tone="bad">Atrasado</Badge>}
                        <button className="btn-outline px-2.5 py-1 text-xs" onClick={() => pay.mutate(e)}><Check size={14} /> Recebi</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {s.notes && <div><div className="label">Observação</div><p>{s.notes}</p></div>}
          {error && <ErrorBox error={error} />}

          <div className="flex flex-wrap justify-between gap-2 border-t border-sand-100 pt-3">
            {s.status === 'concluida' ? (
              <button className="btn-danger" disabled={cancel.isPending} onClick={() => {
                if (window.confirm(`Cancelar a venda ${s.code}?\n\nAs peças voltam para o estoque e a receita sai do Financeiro (inclusive parcelas já recebidas).`)) cancel.mutate();
              }}><Ban size={15} /> Cancelar venda</button>
            ) : (
              <button className="btn-danger" disabled={remove.isPending} onClick={() => window.confirm(`Excluir a venda ${s.code} de vez?`) && remove.mutate()}><Trash2 size={15} /> Excluir</button>
            )}
            <button className="btn-ghost" onClick={onClose}>Fechar</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- Página

export default function Sales() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const filters = status === 'a_receber' ? { payment: 'a_receber', status: 'concluida' } : { status };
  const params = { ...monthRange(month), ...filters, search, page };
  const { data, isLoading } = useQuery({
    queryKey: ['sales', params],
    queryFn: () => api.get<SaleList>(`/sales${qs(params)}`),
    placeholderData: (p) => p,
  });
  const t = data?.totals;
  const isCurrent = month === todayISO().slice(0, 7);

  return (
    <>
      <PageHeader title="Vendas Presenciais" subtitle="Feiras, encomendas e vendas em mãos"
        actions={<button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> Nova venda</button>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-sand-200 bg-white p-1 text-sm">
          {([['', 'Todas'], ['concluida', 'Concluídas'], ['a_receber', 'A receber'], ['cancelada', 'Canceladas']] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setStatus(k); setPage(1); }} className={`rounded-lg px-3 py-1.5 ${status === k ? 'bg-gold-300/25 text-gold-700' : 'text-muted'}`}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-sand-200 bg-white p-1 text-sm">
          <button className="btn-ghost p-1.5" onClick={() => { setMonth(shiftMonth(month, -1)); setPage(1); }} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
          <span className="min-w-36 text-center font-semibold">{monthLabel(month)}</span>
          <button className="btn-ghost p-1.5" onClick={() => { setMonth(shiftMonth(month, 1)); setPage(1); }} aria-label="Próximo mês"><ChevronRight size={18} /></button>
          {!isCurrent && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setMonth(todayISO().slice(0, 7)); setPage(1); }}>Hoje</button>}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:max-sm:gap-3 [&>*]:max-sm:px-3.5">
        <Kpi icon={<HandCoins size={26} strokeWidth={1.6} />} label="Vendido no mês" value={formatBRL(t?.total ?? 0)}>
          <div className="mt-1 text-xs text-muted">{t ? `${t.count} ${t.count === 1 ? 'venda' : 'vendas'} · ${t.pieces} ${t.pieces === 1 ? 'peça' : 'peças'}` : '—'}</div>
        </Kpi>
        <Kpi icon={<TrendingUp size={26} strokeWidth={1.6} />} label="Lucro bruto" value={formatBRL(t?.profit ?? 0)} valueCls="text-good">
          <div className="mt-1 text-xs text-muted">Total vendido − custo das peças</div>
        </Kpi>
        <Kpi icon={<Receipt size={26} strokeWidth={1.6} />} label="Ticket médio" value={formatBRL(t?.average ?? 0)}>
          {t && Number(t.discount) > 0 && <div className="mt-1 text-xs text-muted">{formatBRL(t.discount)} em descontos</div>}
        </Kpi>
        <Kpi icon={<Wallet size={26} strokeWidth={1.6} />} label="Ainda a receber" value={formatBRL(t?.to_receive ?? 0)} valueCls={Number(t?.to_receive ?? 0) > 0 ? 'text-amber-700' : ''}>
          <div className="mt-1 text-xs text-muted">Vendas do mês para pagar depois</div>
        </Kpi>
      </div>

      <section className="card p-4 sm:p-5">
        <PanelTitle icon={<Coins size={22} strokeWidth={1.7} />} subtitle="Toque numa venda para ver as peças, receber parcelas ou cancelar"
          right={(
            <div className="relative w-full sm:w-72">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input className="pl-9" placeholder="Buscar cliente, peça, local ou nº" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
          )}>
          Vendas do mês
        </PanelTitle>
        {isLoading ? <Spinner /> : !data?.data.length ? (
          <Empty>
            {search || status ? 'Nenhuma venda encontrada com esses filtros.' : <>Nenhuma venda presencial neste mês. Use <b>Nova venda</b> para registrar o que vendeu em mãos.</>}
          </Empty>
        ) : (
          <>
            {/* Celular: lista de cartões */}
            <ul className="divide-y divide-sand-100 sm:hidden">
              {data.data.map((s) => (
                <li key={s.id}>
                  <button className={`flex w-full items-center gap-3 py-3 text-left ${s.status === 'cancelada' ? 'text-muted' : ''}`} onClick={() => setOpen(s.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.code} · {s.customer_name ?? s.place ?? 'Sem cliente'}</span>
                      <span className="block text-xs text-muted">{day(s.sold_at)} · {Number(s.pieces ?? 0)} {Number(s.pieces) === 1 ? 'peça' : 'peças'} · {PAYMENT_METHODS[s.payment_method] ?? s.payment_method}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className={`font-semibold tabular-nums ${s.status === 'cancelada' ? 'line-through' : ''}`}>{formatBRL(s.total)}</span>
                      <SaleBadge s={s} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="table min-w-[720px]">
                <thead><tr><th>Venda</th><th>Data</th><th>Cliente</th><th>Peças</th><th>Pagamento</th><th>Situação</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {data.data.map((s) => (
                    <tr key={s.id} className={`cursor-pointer ${s.status === 'cancelada' ? 'text-muted' : ''}`} onClick={() => setOpen(s.id)}>
                      <td className="whitespace-nowrap font-semibold">{s.code}</td>
                      <td className="whitespace-nowrap">{day(s.sold_at)}</td>
                      <td>
                        {s.customer_name ?? <span className="text-muted">—</span>}
                        {s.place && <div className="flex items-center gap-1 text-xs text-muted"><MapPin size={11} /> {s.place}</div>}
                      </td>
                      <td className="tabular-nums">{Number(s.pieces ?? 0)} {Number(s.pieces) === 1 ? 'peça' : 'peças'}</td>
                      <td>{PAYMENT_METHODS[s.payment_method] ?? s.payment_method}</td>
                      <td><SaleBadge s={s} /></td>
                      <td className={`num font-semibold ${s.status === 'cancelada' ? 'line-through' : ''}`}>{formatBRL(s.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.last_page > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
                <span className="text-muted">{page} de {data.last_page}</span>
                <button className="btn-outline" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>Próxima</button>
              </div>
            )}
          </>
        )}
      </section>

      {creating && <NewSaleModal onClose={() => setCreating(false)} onCreated={(s) => { setCreating(false); setOpen(s.id); }} />}
      {open && <SaleModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
