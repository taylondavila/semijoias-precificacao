import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import type { Paginated } from '../lib/types';
import { formatBRL } from '../lib/pricing';
import { Badge, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';

export interface AdminOrder {
  id: number; number: string; status: string; status_label: string; created_at: string; expires_at: string | null; paid_at: string | null;
  customer_name: string; customer_email: string; customer_cpf: string; customer_phone: string; marketing_opt_in: boolean;
  cep: string; street: string; address_number: string; complement: string | null; district: string; city: string; state: string;
  shipping_method: string; shipping_days: string | null; subtotal: string; discount: string; coupon_code: string | null; shipping_price: string;
  gift_wrap: boolean; gift_wrap_price: string; payment_method: string; payment_label: string; payment_discount: string; total: string;
  customer_id: number | null; installments: number; tracking_code: string | null; admin_notes: string | null; items_count?: number;
  payment_provider: string | null; payment_id: string | null; payment_status: string | null; payment_status_detail: string | null;
  items?: { id: number; name: string; sku: string; image: string | null; quantity: number; unit_price: string; total: string; preorder: boolean }[];
}

export const ORDER_STATUSES: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pagamento', pago: 'Pagamento aprovado', em_separacao: 'Em separação', enviado: 'Enviado',
  entregue: 'Entregue', cancelado: 'Cancelado', expirado: 'Expirado',
};
const PAY_STATUS: Record<string, string> = {
  pending: 'aguardando pagamento', approved: 'aprovado', in_process: 'em análise', rejected: 'recusado', cancelled: 'cancelado',
  refunded: 'estornado', charged_back: 'contestado (chargeback)', authorized: 'autorizado',
};
const tone = (s: string) => (['pago', 'em_separacao', 'enviado', 'entregue'].includes(s) ? 'good' : s === 'aguardando_pagamento' ? 'gold' : 'neutral') as 'good' | 'gold' | 'neutral';
const dt = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const cpf = (d: string) => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
const phone = (d: string) => d.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3');

function OrderModal({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: o } = useQuery({ queryKey: ['order', id], queryFn: () => api.get<AdminOrder>(`/orders/${id}`) });
  const [status, setStatus] = useState<string | null>(null);
  const [tracking, setTracking] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.put<AdminOrder>(`/orders/${id}/status`, { status: status ?? o?.status, tracking_code: tracking ?? o?.tracking_code ?? '', admin_notes: notes ?? o?.admin_notes ?? '' }),
    onSuccess: (r) => {
      qc.setQueryData(['order', id], r);
      ['orders', 'products', 'stock', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
  });
  const sync = useMutation({
    mutationFn: () => api.post<AdminOrder>(`/orders/${id}/sync-payment`),
    onSuccess: (r) => { qc.setQueryData(['order', id], r); qc.invalidateQueries({ queryKey: ['orders'] }); setStatus(null); },
  });
  const st = status ?? o?.status ?? '';
  const wa = o ? `https://wa.me/55${o.customer_phone}?text=${encodeURIComponent(`Olá, ${o.customer_name.split(' ')[0]}! Sobre o seu pedido ${o.number}: `)}` : '#';
  return (
    <Modal open onClose={onClose} title={o ? `Pedido ${o.number}` : 'Pedido'}>
      {!o ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone(o.status)}>{o.status_label}</Badge>
            <span className="text-muted">feito em {dt(o.created_at)}</span>
            {o.customer_id && <Badge tone="good">Cliente com conta</Badge>}
            {o.status === 'aguardando_pagamento' && o.expires_at && <span className="text-muted">· reserva até {dt(o.expires_at)}</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="label">Cliente</div>
              <div className="font-medium">{o.customer_name}</div>
              <div>{o.customer_email}</div>
              <div>CPF {cpf(o.customer_cpf)} · {phone(o.customer_phone)}</div>
              <a href={wa} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-gold-700 underline"><MessageCircle size={14} /> Falar no WhatsApp</a>
            </div>
            <div>
              <div className="label">Entrega · {o.shipping_method}</div>
              <div>{o.street}, {o.address_number}{o.complement ? ` – ${o.complement}` : ''}</div>
              <div>{o.district} – {o.city}/{o.state}</div>
              <div>CEP {o.cep.replace(/(\d{5})(\d{3})/, '$1-$2')}</div>
              {o.gift_wrap && <Badge tone="gold">Embalagem para presente</Badge>}
            </div>
          </div>
          <table className="table">
            <thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Total</th></tr></thead>
            <tbody>
              {o.items?.map((i) => (
                <tr key={i.id}><td>{i.name} <span className="text-muted">({i.sku})</span>{i.preorder && <Badge tone="gold">encomenda</Badge>}</td><td className="num">{i.quantity}</td><td className="num">{formatBRL(i.total)}</td></tr>
              ))}
            </tbody>
          </table>
          <dl className="grid grid-cols-[1fr_auto] gap-1">
            <dt>Subtotal</dt><dd className="text-right">{formatBRL(o.subtotal)}</dd>
            {Number(o.discount) > 0 && (<><dt>Cupom {o.coupon_code}</dt><dd className="text-right text-good">– {formatBRL(o.discount)}</dd></>)}
            {o.gift_wrap && (<><dt>Embalagem</dt><dd className="text-right">{formatBRL(o.gift_wrap_price)}</dd></>)}
            <dt>Frete</dt><dd className="text-right">{formatBRL(o.shipping_price)}</dd>
            {Number(o.payment_discount) > 0 && (<><dt>Desconto Pix</dt><dd className="text-right text-good">– {formatBRL(o.payment_discount)}</dd></>)}
            <dt className="font-semibold">Total · {o.payment_label}{o.payment_method === 'cartao' ? ` ${o.installments}x` : ''}</dt><dd className="text-right font-bold">{formatBRL(o.total)}</dd>
          </dl>
          {o.payment_provider === 'mercadopago' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sand-50 px-3 py-2">
              <span>Mercado Pago: <b>{PAY_STATUS[o.payment_status ?? ''] ?? o.payment_status ?? 'aguardando'}</b>{o.payment_id && <span className="text-muted"> · pagamento {o.payment_id}</span>}</span>
              {o.payment_id && <button type="button" className="btn-ghost text-sm" disabled={sync.isPending} onClick={() => sync.mutate()}>{sync.isPending ? 'Consultando…' : 'Consultar agora'}</button>}
            </div>
          )}
          {sync.error && <ErrorBox error={sync.error} />}
          {o.admin_notes && <p className="whitespace-pre-line rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{o.admin_notes}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status" hint={st && ['pago', 'em_separacao', 'enviado', 'entregue'].includes(st) && !['pago', 'em_separacao', 'enviado', 'entregue'].includes(o.status) ? 'Ao salvar, as peças saem do estoque.' : st === 'cancelado' && ['pago', 'em_separacao', 'enviado', 'entregue'].includes(o.status) ? 'Ao salvar, as peças voltam para o estoque.' : undefined}>
              <Select value={st} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries(ORDER_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Código de rastreio"><Input value={tracking ?? o.tracking_code ?? ''} onChange={(e) => setTracking(e.target.value)} placeholder="BR123456789BR" /></Field>
            <Field label="Observações internas" className="sm:col-span-2"><Input value={notes ?? o.admin_notes ?? ''} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
          {save.error && <ErrorBox error={save.error} />}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={onClose}>Fechar</button>
            <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Orders() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['orders', status, search, page],
    queryFn: () => api.get<Paginated<AdminOrder> & { counts: Record<string, number> }>(`/orders${qs({ status, search, page })}`),
    placeholderData: (p) => p,
  });
  const counts = data?.counts ?? {};
  return (
    <>
      <PageHeader title="Pedidos da loja" subtitle="Pedidos feitos na loja virtual. Confirme o pagamento para baixar o estoque." />
      <div className="mb-4 flex flex-wrap gap-2">
        <button className={`rounded-full border px-3 py-1 text-sm ${!status ? 'border-gold-400 bg-[#fdf1e0] text-gold-700' : 'border-sand-200 bg-white'}`} onClick={() => { setStatus(''); setPage(1); }}>
          Todos
        </button>
        {Object.entries(ORDER_STATUSES).map(([k, l]) => (
          <button key={k} className={`rounded-full border px-3 py-1 text-sm ${status === k ? 'border-gold-400 bg-[#fdf1e0] text-gold-700' : 'border-sand-200 bg-white'}`} onClick={() => { setStatus(k); setPage(1); }}>
            {l} {counts[k] ? <b>({counts[k]})</b> : null}
          </button>
        ))}
      </div>
      <section className="card p-4 sm:p-5">
        <div className="relative mb-3 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Buscar por número, nome ou e-mail" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {isLoading ? <Spinner /> : !data?.data.length ? <Empty>Nenhum pedido ainda. Eles aparecem aqui assim que alguém compra na loja.</Empty> : (
          <div className="overflow-x-auto">
            <table className="table min-w-[760px]">
              <thead><tr><th>Pedido</th><th>Data</th><th>Cliente</th><th>Pagamento</th><th>Status</th><th className="num">Total</th></tr></thead>
              <tbody>
                {data.data.map((o) => (
                  <tr key={o.id} className="cursor-pointer hover:bg-sand-50" onClick={() => setOpen(o.id)}>
                    <td className="font-semibold">{o.number}</td>
                    <td className="whitespace-nowrap text-muted">{dt(o.created_at)}</td>
                    <td>{o.customer_name}<div className="text-xs text-muted">{o.customer_email}</div></td>
                    <td>{o.payment_label}</td>
                    <td><Badge tone={tone(o.status)}>{o.status_label}</Badge></td>
                    <td className="num font-semibold">{formatBRL(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.last_page > 1 && (
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <span className="self-center text-sm">{page} / {data.last_page}</span>
            <button className="btn-ghost" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>Próxima</button>
          </div>
        )}
      </section>
      {open && <OrderModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
