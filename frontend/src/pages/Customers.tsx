import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import type { Paginated } from '../lib/types';
import { formatBRL } from '../lib/pricing';
import { Badge, Empty, Input, Modal, PageHeader, Spinner } from '../components/ui';
import { ORDER_STATUSES } from './Orders';

interface CustomerRow {
  id: number; name: string; email: string; phone: string | null; cpf: string | null; marketing_opt_in: boolean;
  created_at: string; last_login_at: string | null; orders_count: number; total_spent: string; last_order_at: string | null;
}
interface CustomerDetail {
  id: number; name: string; email: string; phone: string | null; cpf: string | null; marketing_opt_in: boolean; birth_date: string | null;
  created_at: string; last_login_at: string | null;
  addresses: { id: number; label: string | null; cep: string; street: string; number: string; complement: string | null; district: string; city: string; state: string; is_default: boolean }[];
  orders: { id: number; number: string; status: string; status_label: string; total: string; created_at: string }[];
}

const day = (s: string) => new Date(s).toLocaleDateString('pt-BR');
const cpf = (d: string) => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
const phone = (d: string) => d.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3');

function CustomerModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { data: c } = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<CustomerDetail>(`/customers/${id}`) });
  return (
    <Modal open onClose={onClose} title={c?.name ?? 'Cliente'}>
      {!c ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <div className="grid gap-1 sm:grid-cols-2">
            <div><span className="text-muted">E-mail:</span> {c.email}</div>
            {c.phone && <div><span className="text-muted">Telefone:</span> {phone(c.phone)}</div>}
            {c.cpf && <div><span className="text-muted">CPF:</span> {cpf(c.cpf)}</div>}
            {c.birth_date && <div><span className="text-muted">Nascimento:</span> {c.birth_date.split('-').reverse().join('/')}</div>}
            <div><span className="text-muted">Cliente desde:</span> {day(c.created_at)}</div>
            <div><span className="text-muted">Novidades por e-mail:</span> {c.marketing_opt_in ? 'aceita' : 'não aceita'}</div>
          </div>
          {c.phone && (
            <a className="btn-ghost inline-flex" href={`https://wa.me/55${c.phone}?text=${encodeURIComponent(`Olá, ${c.name.split(' ')[0]}! `)}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={16} /> Chamar no WhatsApp
            </a>
          )}
          {!!c.addresses.length && (
            <div>
              <h3 className="mb-1 font-semibold">Endereços</h3>
              <ul className="space-y-1">
                {c.addresses.map((a) => (
                  <li key={a.id}>{a.is_default && <Badge tone="gold">Principal</Badge>} {a.street}, {a.number}{a.complement ? ` – ${a.complement}` : ''} · {a.district} · {a.city}/{a.state} · CEP {a.cep}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h3 className="mb-1 font-semibold">Pedidos ({c.orders.length})</h3>
            {!c.orders.length ? <p className="text-muted">Nenhum pedido com esta conta ainda.</p> : (
              <table className="table">
                <tbody>
                  {c.orders.map((o) => (
                    <tr key={o.id}><td className="font-semibold">{o.number}</td><td className="text-muted">{day(o.created_at)}</td><td>{ORDER_STATUSES[o.status] ?? o.status_label}</td><td className="num">{formatBRL(o.total)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Customers() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['customers', search, page],
    queryFn: () => api.get<Paginated<CustomerRow>>(`/customers${qs({ search, page })}`),
    placeholderData: (p) => p,
  });
  return (
    <>
      <PageHeader title="Clientes da loja" subtitle="Quem criou conta na loja virtual. Total comprado considera só pedidos pagos." />
      <section className="card p-4 sm:p-5">
        <div className="relative mb-3 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Buscar por nome, e-mail, CPF ou telefone" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {isLoading ? <Spinner /> : !data?.data.length ? <Empty>{search ? 'Nenhuma cliente encontrada.' : 'Nenhuma cliente cadastrada ainda. Elas aparecem aqui quando criam conta na loja.'}</Empty> : (
          <div className="overflow-x-auto">
            <table className="table min-w-[760px]">
              <thead><tr><th>Cliente</th><th>Telefone</th><th>Cadastro</th><th>Último pedido</th><th className="num">Pedidos</th><th className="num">Total comprado</th></tr></thead>
              <tbody>
                {data.data.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-sand-50" onClick={() => setOpen(c.id)}>
                    <td className="font-semibold">{c.name}<div className="text-xs font-normal text-muted">{c.email}</div></td>
                    <td className="whitespace-nowrap">{c.phone ? phone(c.phone) : '—'}</td>
                    <td className="whitespace-nowrap text-muted">{day(c.created_at)}</td>
                    <td className="whitespace-nowrap text-muted">{c.last_order_at ? day(c.last_order_at) : '—'}</td>
                    <td className="num">{c.orders_count}</td>
                    <td className="num font-semibold">{formatBRL(c.total_spent)}</td>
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
      {open && <CustomerModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
