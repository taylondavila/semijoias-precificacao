import { useDeferredValue, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, AlertTriangle, ArrowDownCircle, ArrowUpCircle, Search, X } from 'lucide-react';
import { api, qs } from '../lib/api';
import { MOVEMENT_TYPES, type Material, type Paginated, type Product, type StockMovement } from '../lib/types';
import { formatBRL, formatNum } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Stat, Toggle } from '../components/ui';
import { Thumb } from '../components/kit';
import { formatQty, qtyProblem } from '../lib/stockUnits';

type StockProduct = Product & { reserved?: number; available?: number };
type Overview = { materials: Material[]; products: StockProduct[] };

/** Texto para busca: minúsculo e sem acento ("brinco pérola" acha "perola"). */
const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const matches = (i: { name: string; sku: string }, q: string) => !q || norm(i.name).includes(q) || norm(i.sku).includes(q);

const matLow = (m: Material) => m.low_stock;
const prodLow = (p: Product) => Number(p.stock_min) > 0 && Number(p.stock_qty) <= Number(p.stock_min);

type Status = '' | 'baixo' | 'zerado' | 'com' | 'reservado';
type Sort = 'nome' | 'saldo-asc' | 'saldo-desc' | 'valor-desc';
const STATUS: Record<Exclude<Status, ''>, string> = { baixo: 'Estoque baixo', zerado: 'Zerados', com: 'Com estoque', reservado: 'Reservados pela loja' };
const SORTS: Record<Sort, string> = { nome: 'Nome (A–Z)', 'saldo-asc': 'Menor saldo', 'saldo-desc': 'Maior saldo', 'valor-desc': 'Maior valor em estoque' };

function MovementModal({ data, onClose, preset }: { data: Overview; onClose: () => void; preset?: { item_type: string; item_id: string } }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ item_type: preset?.item_type ?? 'material', item_id: preset?.item_id ?? '', type: 'entrada', quantity: '', unit_cost: '', notes: '', add_expense: false });
  const [find, setFind] = useState('');
  const items: (Material | Product)[] = f.item_type === 'material' ? data.materials : data.products;
  const item = items.find((i) => String(i.id) === f.item_id) as (Material & Product) | undefined;
  const q = norm(find);
  // Mantém o item escolhido na lista mesmo que não bata com a busca.
  const options = items.filter((i) => matches(i, q) || String(i.id) === f.item_id);
  const unit = f.item_type === 'material' ? item?.consumption_unit ?? '' : item?.stock_unit ?? 'UN';
  const problem = f.item_type === 'produto' ? qtyProblem(unit, f.quantity) : null;
  const needsNotes = f.type !== 'entrada';
  const save = useMutation({
    mutationFn: () => api.post('/stock/movements', { ...f, unit_cost: f.unit_cost || null }),
    onSuccess: () => { ['stock', 'movements', 'materials', 'products', 'dashboard', 'finance-summary', 'finance-entries'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Movimentar estoque">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Item">
            <Select value={f.item_type} onChange={(e) => { setF({ ...f, item_type: e.target.value, item_id: '' }); setFind(''); }}>
              <option value="material">Material</option><option value="produto">Produto</option>
            </Select>
          </Field>
          <Field label="Tipo de movimentação">
            <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="entrada">Entrada (compra)</option><option value="saida">Saída (venda/uso)</option>
              <option value="perda">Perda</option><option value="ajuste">Ajuste de inventário</option>
            </Select>
          </Field>
          <Field label={f.item_type === 'material' ? 'Material' : 'Produto'} className="sm:col-span-2"
            hint={q ? (options.length ? `${options.length} encontrado(s)` : 'Nada encontrado com essa busca') : undefined}>
            <div className="space-y-2">
              <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <Input className="pl-9" placeholder="Pesquisar por nome ou código" value={find}
                  onChange={(e) => {
                    setFind(e.target.value);
                    // Se só sobrar um item, já deixa selecionado.
                    const found = items.filter((i) => matches(i, norm(e.target.value)));
                    if (e.target.value && found.length === 1) setF((cur) => ({ ...cur, item_id: String(found[0].id) }));
                  }} /></div>
              <Select value={f.item_id} onChange={(e) => setF({ ...f, item_id: e.target.value })} required>
                <option value="">Selecione</option>
                {options.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.sku}) · saldo {'stock_unit' in i ? formatQty(i.stock_qty, i.stock_unit) : `${formatNum(i.stock_qty)} ${(i as Material).consumption_unit}`}</option>)}
              </Select>
            </div>
          </Field>
          <Field label={f.type === 'ajuste' ? 'Novo saldo' : 'Quantidade'} hint={f.item_type === 'material' && item?.calc_type === 'metro' ? 'Correntes são controladas em centímetros (1 m = 100 cm)' : undefined}>
            <NumInput value={f.quantity} onChange={(v) => setF({ ...f, quantity: v })} suffix={unit} required />
            {problem && <p className="mt-1 text-xs text-bad">{problem}</p>}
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
          <Field label={needsNotes ? 'Justificativa *' : 'Justificativa (opcional)'} className="sm:col-span-2" hint={needsNotes ? 'Obrigatória para saída, perda e ajuste. Fica no histórico.' : undefined}>
            <Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} required={needsNotes} maxLength={1000} placeholder={f.type === 'ajuste' ? 'Ex.: contagem do inventário' : f.type === 'entrada' ? 'Ex.: compra do fornecedor' : 'Ex.: peça com defeito'} />
          </Field>
        </div>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={save.isPending || !!problem}>Registrar</button></div>
      </form>
    </Modal>
  );
}

export default function Stock() {
  const [tab, setTab] = useState<'saldo' | 'mov'>('saldo');
  const [modal, setModal] = useState<{ item_type: string; item_id: string } | null | undefined>(undefined);
  const [filters, setFilters] = useState({ item_type: '', type: '', from: '', to: '' });
  const [movSearch, setMovSearch] = useState('');
  const movQ = useDeferredValue(movSearch.trim());
  const [page, setPage] = useState(1);
  // Filtros da aba Saldos.
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'' | 'material' | 'produto'>('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState<Status>('');
  const [sort, setSort] = useState<Sort>('nome');
  const { data, isLoading } = useQuery({ queryKey: ['stock'], queryFn: () => api.get<Overview>('/stock') });
  const movs = useQuery({
    queryKey: ['movements', filters, movQ, page], queryFn: () => api.get<Paginated<StockMovement>>(`/stock/movements${qs({ ...filters, search: movQ, page })}`),
    enabled: tab === 'mov', placeholderData: (p) => p,
  });

  const low = data ? [...data.materials.filter(matLow), ...data.products.filter(prodLow)] : [];

  const view = useMemo(() => {
    if (!data) return null;
    const q = norm(search);
    const byCat = (i: Material | Product) => !cat || i.category?.name === cat;
    const matOk = (m: Material) => {
      const qty = Number(m.stock_qty);
      return status === 'baixo' ? matLow(m) : status === 'zerado' ? qty <= 0 : status === 'com' ? qty > 0 : status === 'reservado' ? false : true;
    };
    const prodOk = (p: StockProduct) => {
      const qty = Number(p.stock_qty);
      return status === 'baixo' ? prodLow(p) : status === 'zerado' ? qty <= 0 : status === 'com' ? qty > 0 : status === 'reservado' ? (p.reserved ?? 0) > 0 : true;
    };
    const order = <T extends Material | StockProduct>(list: T[], value: (i: T) => number) => {
      if (sort === 'nome') return list;
      const k = sort === 'saldo-asc' ? (i: T) => Number(i.stock_qty) : sort === 'saldo-desc' ? (i: T) => -Number(i.stock_qty) : (i: T) => -value(i);
      return [...list].sort((a, b) => k(a) - k(b) || a.name.localeCompare(b.name, 'pt-BR'));
    };
    const materials = order(data.materials.filter((m) => matches(m, q) && byCat(m) && matOk(m)), (m) => Number(m.stock_value));
    const products = order(data.products.filter((p) => matches(p, q) && byCat(p) && prodOk(p)), (p) => Number(p.stock_qty) * Number(p.unit_cost));
    return { materials: show === 'produto' ? null : materials, products: show === 'material' ? null : products };
  }, [data, search, show, cat, status, sort]);

  const totals = useMemo(() => {
    if (!data) return null;
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    return {
      matValue: sum(data.materials.map((m) => Number(m.stock_value))),
      prodCost: sum(data.products.map((p) => Math.max(0, Number(p.stock_qty)) * Number(p.unit_cost))),
      prodSale: sum(data.products.map((p) => Math.max(0, Number(p.stock_qty)) * Number(p.sale_price))),
      prodInStock: data.products.filter((p) => Number(p.stock_qty) > 0).length,
      zero: data.materials.filter((m) => Number(m.stock_qty) <= 0).length + data.products.filter((p) => Number(p.stock_qty) <= 0).length,
      reserved: sum(data.products.map((p) => p.reserved ?? 0)),
    };
  }, [data]);

  const categories = useMemo(() => {
    if (!data) return [];
    const list = show === 'material' ? data.materials : show === 'produto' ? data.products : [...data.materials, ...data.products];
    return [...new Set(list.map((i) => i.category?.name).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [data, show]);

  const filtering = !!(search || show || cat || status || sort !== 'nome');
  const clear = () => { setSearch(''); setShow(''); setCat(''); setStatus(''); setSort('nome'); };
  const found = view ? (view.materials?.length ?? 0) + (view.products?.length ?? 0) : 0;
  const single = show !== '';
  const nothing = <Empty>Nenhum item encontrado com esses filtros. <button className="font-medium text-gold-700 underline" onClick={clear}>Limpar filtros</button></Empty>;

  return (
    <>
      <PageHeader title="Estoque" subtitle="Entradas, saídas, produção e alertas de estoque mínimo"
        actions={<button className="btn-primary" onClick={() => setModal(null)}><Plus size={16} /> Movimentar</button>} />
      {low.length > 0 && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-900">
          <div>
            <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={16} /> Estoque mínimo atingido</div>
            {low.map((i) => i.name).join(' · ')}
          </div>
          {!(tab === 'saldo' && status === 'baixo') && (
            <button className="btn-outline px-3 py-1 text-xs" onClick={() => { setTab('saldo'); setStatus('baixo'); }}>Ver só esses</button>
          )}
        </div>
      )}
      <div className="mb-4 inline-flex rounded-xl border border-sand-200 bg-white p-1 text-sm">
        {([['saldo', 'Saldos'], ['mov', 'Histórico de movimentações']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? 'bg-gold-300/25 text-gold-700' : 'text-muted'}`}>{l}</button>
        ))}
      </div>

      {isLoading || !data || !view || !totals ? <Spinner /> : tab === 'saldo' ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Materiais em estoque" value={formatBRL(totals.matValue)} hint="pelo custo médio" />
            <Stat label="Produtos com saldo" value={`${totals.prodInStock} de ${data.products.length}`} hint={<>custo {formatBRL(totals.prodCost)} · venda {formatBRL(totals.prodSale)}{totals.reserved > 0 && <> · {totals.reserved} reservada(s)</>}</>} tone="gold" />
            <button className="h-full text-left [&>div]:h-full" onClick={() => { setStatus(status === 'baixo' ? '' : 'baixo'); }} title="Filtrar">
              <Stat label="Estoque baixo" value={low.length} hint={status === 'baixo' ? 'filtrando · toque para tirar' : 'toque para filtrar'} tone={low.length ? 'bad' : 'default'} />
            </button>
            <button className="h-full text-left [&>div]:h-full" onClick={() => { setStatus(status === 'zerado' ? '' : 'zerado'); }} title="Filtrar">
              <Stat label="Zerados" value={totals.zero} hint={status === 'zerado' ? 'filtrando · toque para tirar' : 'toque para filtrar'} />
            </button>
          </div>

          <div className="card mb-4 p-3">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
              <div className="relative col-span-2 lg:col-span-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <Input className="pl-9 pr-9" placeholder="Pesquisar por nome ou código" value={search} onChange={(e) => setSearch(e.target.value)} />
                {search && <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink" onClick={() => setSearch('')} aria-label="Limpar busca"><X size={14} /></button>}
              </div>
              <Select value={show} onChange={(e) => { setShow(e.target.value as typeof show); setCat(''); }} aria-label="Mostrar">
                <option value="">Materiais e produtos</option><option value="produto">Só produtos</option><option value="material">Só materiais</option>
              </Select>
              <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
                <option value="">Todas as categorias</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Situação">
                <option value="">Qualquer saldo</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
              <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar">
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </div>
            {filtering && (
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>{found} {found === 1 ? 'item encontrado' : 'itens encontrados'}</span>
                <button className="font-medium text-gold-700 hover:underline" onClick={clear}>Limpar filtros</button>
              </div>
            )}
          </div>

          <div className={`grid gap-4 [&>*]:min-w-0 ${single ? '' : 'xl:grid-cols-2'}`}>
          {view.materials && (
          <Card title={`Materiais${filtering ? ` (${view.materials.length})` : ''}`}>
            {!data.materials.length ? <Empty>Sem materiais.</Empty> : !view.materials.length ? nothing : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>Material</th><th className="num">Saldo</th><th className="num">Mínimo</th><th className="num">Custo médio</th><th className="num">Valor</th><th /></tr></thead>
                <tbody>{view.materials.map((m) => (
                  <tr key={m.id}>
                    <td><div className="flex items-center gap-3"><Thumb src={m.photo_url} className="size-12" /><div><div className="font-medium">{m.name}</div><div className="text-xs text-muted">{m.sku}{m.category ? ` · ${m.category.name}` : ''}</div></div></div></td>
                    <td className="num">{Number(m.stock_qty) <= 0 ? <Badge tone="bad">zerado</Badge> : m.low_stock && <Badge tone="warn">baixo</Badge>} {formatNum(m.stock_qty)} {m.consumption_unit}{m.calc_type === 'metro' && <div className="text-xs text-muted">{formatNum(Number(m.stock_qty) / 100)} m</div>}</td>
                    <td className="num text-muted">{formatNum(m.stock_min)}</td>
                    <td className="num">{formatBRL(m.average_cost)}<span className="text-xs text-muted">/{m.consumption_unit}</span></td>
                    <td className="num">{formatBRL(m.stock_value)}</td>
                    <td><button className="btn-ghost px-2 py-1 text-xs" onClick={() => setModal({ item_type: 'material', item_id: String(m.id) })}>Movimentar</button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            {status === 'reservado' && <p className="mt-3 text-xs text-muted">Reservas da loja valem só para produtos.</p>}
          </Card>
          )}
          {view.products && (
          <Card title={`Produtos prontos${filtering ? ` (${view.products.length})` : ''}`}>
            {!data.products.length ? <Empty>Sem produtos.</Empty> : !view.products.length ? nothing : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>Produto</th><th className="num">Saldo</th><th className="num">Reservado</th><th className="num">Custo</th><th className="num">Valor de venda</th><th /></tr></thead>
                <tbody>{view.products.map((p) => (
                  <tr key={p.id}>
                    <td><div className="flex items-center gap-3"><Thumb src={p.photo_url} className="size-12" /><div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.sku}{p.category ? ` · ${p.category.name}` : ''}</div></div></div></td>
                    <td className="num">{Number(p.stock_qty) <= 0 ? <Badge tone="bad">zerado</Badge> : prodLow(p) && <Badge tone="warn">baixo</Badge>} {formatQty(p.stock_qty, p.stock_unit)}</td>
                    <td className="num">{p.reserved ? <><span className="font-medium text-gold-700">{p.reserved}</span><div className="text-xs text-muted">{p.available} livre(s)</div></> : <span className="text-muted">—</span>}</td>
                    <td className="num">{formatBRL(Number(p.stock_qty) * Number(p.unit_cost))}</td>
                    <td className="num">{formatBRL(Number(p.stock_qty) * Number(p.sale_price))}</td>
                    <td><button className="btn-ghost px-2 py-1 text-xs" onClick={() => setModal({ item_type: 'produto', item_id: String(p.id) })}>Movimentar</button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            <p className="mt-3 text-xs text-muted">Reservado: peças de pedidos da loja aguardando pagamento. Para produzir peças e dar baixa automática nos materiais, abra o produto em Montagem e clique em "Produzir".</p>
          </Card>
          )}
          </div>
        </>
      ) : (
        <Card>
          <div className="relative mb-2"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input className="pl-9" placeholder="Pesquisar produto ou material por nome ou código" value={movSearch} onChange={(e) => { setMovSearch(e.target.value); setPage(1); }} /></div>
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
          {movs.isLoading ? <Spinner /> : !movs.data?.data.length ? <Empty>{movQ ? 'Nenhuma movimentação para essa busca.' : 'Nenhuma movimentação.'}</Empty> : (<>
            <div className="overflow-x-auto"><table className="table">
              <thead><tr><th>Data</th><th>Item</th><th>Tipo</th><th className="num">Quantidade</th><th className="num">Saldo após</th><th>Usuário</th><th>Justificativa</th></tr></thead>
              <tbody>{movs.data.data.map((mv) => {
                const q = Number(mv.quantity);
                return (
                  <tr key={mv.id}>
                    <td className="whitespace-nowrap text-muted">{new Date(mv.created_at).toLocaleString('pt-BR')}</td>
                    <td><div className="flex items-center gap-2"><Thumb src={mv.item?.photo_url} className="size-9" /><span>{mv.item?.name ?? '—'} <span className="text-xs text-muted">{mv.item_type.endsWith('Material') ? 'material' : 'produto'}</span></span></div></td>
                    <td><Badge tone={mv.type === 'perda' ? 'bad' : mv.type === 'entrada' ? 'good' : 'neutral'}>{MOVEMENT_TYPES[mv.type]}</Badge></td>
                    <td className={`num whitespace-nowrap ${q < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{q < 0 ? <ArrowDownCircle size={14} className="mr-1 inline" /> : <ArrowUpCircle size={14} className="mr-1 inline" />}{formatNum(q, 4)} {mv.unit}</td>
                    <td className="num whitespace-nowrap">{formatNum(mv.balance_after, 4)} {mv.unit}</td>
                    <td className="text-xs">{mv.responsible ?? '—'}</td>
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
