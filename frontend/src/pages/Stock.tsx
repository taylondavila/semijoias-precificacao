import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, AlertTriangle, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { MOVEMENT_TYPES, type Material, type Paginated, type Product, type StockMovement } from '../lib/types';
import { formatBRL, formatNum } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';
import { Thumb } from '../components/kit';

type Overview = { materials: Material[]; products: Product[] };

function MovementModal({ data, onClose, preset }: { data: Overview; onClose: () => void; preset?: { item_type: string; item_id: string } }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ item_type: preset?.item_type ?? 'material', item_id: preset?.item_id ?? '', type: 'entrada', quantity: '', unit_cost: '', notes: '', add_expense: false });
  const items = f.item_type === 'material' ? data.materials : data.products;
  const item = items.find((i) => String(i.id) === f.item_id) as (Material & Product) | undefined;
  const unit = f.item_type === 'material' ? item?.consumption_unit ?? '' : 'un';
  const save = useMutation({
    mutationFn: () => api.post('/stock/movements', { ...f, unit_cost: f.unit_cost || null }),
    onSuccess: () => { ['stock', 'movements', 'materials', 'products', 'dashboard', 'finance-summary', 'finance-entries'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Movimentar estoque">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Item">
            <Select value={f.item_type} onChange={(e) => setF({ ...f, item_type: e.target.value, item_id: '' })}>
              <option value="material">Material</option><option value="produto">Produto</option>
            </Select>
          </Field>
          <Field label="Tipo de movimentação">
            <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="entrada">Entrada (compra)</option><option value="saida">Saída (venda/uso)</option>
              <option value="perda">Perda</option><option value="ajuste">Ajuste de inventário</option>
            </Select>
          </Field>
          <Field label={f.item_type === 'material' ? 'Material' : 'Produto'} className="sm:col-span-2">
            <Select value={f.item_id} onChange={(e) => setF({ ...f, item_id: e.target.value })} required>
              <option value="">Selecione</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.sku}) · saldo {formatNum(i.stock_qty)}</option>)}
            </Select>
          </Field>
          <Field label={f.type === 'ajuste' ? 'Novo saldo' : 'Quantidade'} hint={f.item_type === 'material' && item?.calc_type === 'metro' ? 'Correntes são controladas em centímetros (1 m = 100 cm)' : undefined}>
            <NumInput value={f.quantity} onChange={(v) => setF({ ...f, quantity: v })} suffix={unit} required />
          </Field>
          {f.type === 'entrada' && f.item_type === 'material' && (
            <Field label={`Custo por ${unit || 'unidade'}`} hint="Atualiza o custo médio de compra">
              <NumInput prefix="R$" value={f.unit_cost} onChange={(v) => setF({ ...f, unit_cost: v })} placeholder={item ? String(Number(item.unit_cost).toFixed(4)).replace('.', ',') : ''} />
            </Field>
          )}
          {f.type === 'entrada' && f.item_type === 'material' && (
            <div className="sm:col-span-2">
              <Toggle checked={f.add_expense} onChange={(v) => setF({ ...f, add_expense: v })} label="Lançar esta compra como despesa paga no Financeiro" />
            </div>
          )}
          <Field label="Observação" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={save.isPending}>Registrar</button></div>
      </form>
    </Modal>
  );
}

export default function Stock() {
  const [tab, setTab] = useState<'saldo' | 'mov'>('saldo');
  const [modal, setModal] = useState<{ item_type: string; item_id: string } | null | undefined>(undefined);
  const [filters, setFilters] = useState({ item_type: '', type: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['stock'], queryFn: () => api.get<Overview>('/stock') });
  const movs = useQuery({ queryKey: ['movements', filters, page], queryFn: () => api.get<Paginated<StockMovement>>(`/stock/movements${qs({ ...filters, page })}`), enabled: tab === 'mov' });

  const low = data ? [...data.materials.filter((m) => m.low_stock), ...data.products.filter((p) => Number(p.stock_min) > 0 && Number(p.stock_qty) <= Number(p.stock_min))] : [];

  return (
    <>
      <PageHeader title="Estoque" subtitle="Entradas, saídas, produção e alertas de estoque mínimo"
        actions={<button className="btn-primary" onClick={() => setModal(null)}><Plus size={16} /> Movimentar</button>} />
      {low.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={16} /> Estoque mínimo atingido</div>
          {low.map((i) => i.name).join(' · ')}
        </div>
      )}
      <div className="mb-4 inline-flex rounded-xl border border-sand-200 bg-white p-1 text-sm">
        {([['saldo', 'Saldos'], ['mov', 'Histórico de movimentações']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? 'bg-gold-300/25 text-gold-700' : 'text-muted'}`}>{l}</button>
        ))}
      </div>

      {isLoading || !data ? <Spinner /> : tab === 'saldo' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Materiais">
            {!data.materials.length ? <Empty>Sem materiais.</Empty> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>Material</th><th className="num">Saldo</th><th className="num">Mínimo</th><th className="num">Custo médio</th><th className="num">Valor</th><th /></tr></thead>
                <tbody>{data.materials.map((m) => (
                  <tr key={m.id}>
                    <td><div className="flex items-center gap-3"><Thumb src={m.photo_url} className="size-12" /><div><div className="font-medium">{m.name}</div><div className="text-xs text-muted">{m.sku}</div></div></div></td>
                    <td className="num">{m.low_stock && <Badge tone="warn">baixo</Badge>} {formatNum(m.stock_qty)} {m.consumption_unit}{m.calc_type === 'metro' && <div className="text-xs text-muted">{formatNum(Number(m.stock_qty) / 100)} m</div>}</td>
                    <td className="num text-muted">{formatNum(m.stock_min)}</td>
                    <td className="num">{formatBRL(m.average_cost)}<span className="text-xs text-muted">/{m.consumption_unit}</span></td>
                    <td className="num">{formatBRL(m.stock_value)}</td>
                    <td><button className="btn-ghost px-2 py-1 text-xs" onClick={() => setModal({ item_type: 'material', item_id: String(m.id) })}>Movimentar</button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>
          <Card title="Produtos prontos">
            {!data.products.length ? <Empty>Sem produtos.</Empty> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>Produto</th><th className="num">Saldo</th><th className="num">Custo</th><th className="num">Valor de venda</th><th /></tr></thead>
                <tbody>{data.products.map((p) => (
                  <tr key={p.id}>
                    <td><div className="flex items-center gap-3"><Thumb src={p.photo_url} className="size-12" /><div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.sku}</div></div></div></td>
                    <td className="num">{Number(p.stock_min) > 0 && Number(p.stock_qty) <= Number(p.stock_min) && <Badge tone="warn">baixo</Badge>} {formatNum(p.stock_qty, 0)} un</td>
                    <td className="num">{formatBRL(Number(p.stock_qty) * Number(p.unit_cost))}</td>
                    <td className="num">{formatBRL(Number(p.stock_qty) * Number(p.sale_price))}</td>
                    <td><button className="btn-ghost px-2 py-1 text-xs" onClick={() => setModal({ item_type: 'produto', item_id: String(p.id) })}>Movimentar</button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            <p className="mt-3 text-xs text-muted">Para produzir peças e dar baixa automática nos materiais, abra o produto em Montagem e clique em "Produzir".</p>
          </Card>
        </div>
      ) : (
        <Card>
          <div className="mb-3 grid gap-2 sm:grid-cols-4">
            <Select value={filters.item_type} onChange={(e) => { setFilters({ ...filters, item_type: e.target.value }); setPage(1); }}>
              <option value="">Materiais e produtos</option><option value="material">Materiais</option><option value="produto">Produtos</option>
            </Select>
            <Select value={filters.type} onChange={(e) => { setFilters({ ...filters, type: e.target.value }); setPage(1); }}>
              <option value="">Todos os tipos</option>{Object.entries(MOVEMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Input type="date" value={filters.from} onChange={(e) => { setFilters({ ...filters, from: e.target.value }); setPage(1); }} />
            <Input type="date" value={filters.to} onChange={(e) => { setFilters({ ...filters, to: e.target.value }); setPage(1); }} />
          </div>
          {movs.isLoading ? <Spinner /> : !movs.data?.data.length ? <Empty>Nenhuma movimentação.</Empty> : (<>
            <div className="overflow-x-auto"><table className="table">
              <thead><tr><th>Data</th><th>Item</th><th>Tipo</th><th className="num">Quantidade</th><th className="num">Saldo após</th><th>Obs.</th></tr></thead>
              <tbody>{movs.data.data.map((mv) => {
                const q = Number(mv.quantity);
                return (
                  <tr key={mv.id}>
                    <td className="whitespace-nowrap text-muted">{new Date(mv.created_at).toLocaleString('pt-BR')}</td>
                    <td><div className="flex items-center gap-2"><Thumb src={mv.item?.photo_url} className="size-9" /><span>{mv.item?.name ?? '—'} <span className="text-xs text-muted">{mv.item_type.endsWith('Material') ? 'material' : 'produto'}</span></span></div></td>
                    <td><Badge tone={mv.type === 'perda' ? 'bad' : mv.type === 'entrada' ? 'good' : 'neutral'}>{MOVEMENT_TYPES[mv.type]}</Badge></td>
                    <td className={`num ${q < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{q < 0 ? <ArrowDownCircle size={14} className="mr-1 inline" /> : <ArrowUpCircle size={14} className="mr-1 inline" />}{formatNum(q)}</td>
                    <td className="num">{formatNum(mv.balance_after)}</td>
                    <td className="text-xs text-muted">{mv.notes}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            {movs.data.last_page > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
                <span className="text-muted">{page} de {movs.data.last_page}</span>
                <button className="btn-outline" disabled={page >= movs.data.last_page} onClick={() => setPage(page + 1)}>Próxima</button>
              </div>
            )}
          </>)}
        </Card>
      )}
      {modal !== undefined && data && <MovementModal data={data} preset={modal ?? undefined} onClose={() => setModal(undefined)} />}
    </>
  );
}
