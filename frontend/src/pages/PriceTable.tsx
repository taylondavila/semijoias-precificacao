import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Printer, Percent, Search, ArrowUpDown, AlertTriangle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories, useSettings } from '../lib/hooks';
import type { Product } from '../lib/types';
import { formatBRL, formatPct, type MetodoLucro } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle } from '../components/ui';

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

export default function PriceTable() {
  const { data: cats } = useCategories();
  const { data: settings } = useSettings();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState('name');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [sel, setSel] = useState<number[]>([]);
  const [bulk, setBulk] = useState(false);
  const params = { search, category_id: cat, sort, dir };
  const { data, isLoading } = useQuery({ queryKey: ['price-table', params], queryFn: () => api.get<Row[]>(`/price-table${qs(params)}`) });
  const catName = (id: number | null) => cats?.find((c) => c.id === id)?.name ?? '—';
  const sortBy = (s: string) => { if (sort === s) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(s); setDir(s === 'name' ? 'asc' : 'desc'); } };
  const h = (k: string, children: string, num?: boolean) => (
    <th key={k} className={num ? 'num' : ''}><button className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy(k)}>{children}<ArrowUpDown size={12} className={sort === k ? 'text-gold-600' : 'opacity-40'} /></button></th>
  );
  const expected = Number(settings?.expected_margin ?? 0);

  return (
    <>
      <PageHeader title="Tabela de preços" subtitle={`${settings?.store_name ?? ''} · atualizada em ${new Date().toLocaleDateString('pt-BR')}`}
        actions={<>
          <button className="btn-outline" onClick={() => setBulk(true)}><Percent size={16} /> Margem em massa</button>
          <button className="btn-outline" onClick={() => api.download(`/price-table/export${qs(params)}`, `tabela-de-precos.csv`)}><Download size={16} /> Excel / CSV</button>
          <button className="btn-outline" onClick={() => window.print()}><Printer size={16} /> Imprimir</button>
        </>} />
      <Card>
        <div className="no-print mb-3 grid gap-2 sm:grid-cols-[1fr_220px]">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input className="pl-9" placeholder="Pesquisar por nome ou código" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        {isLoading ? <Spinner /> : !data?.length ? <Empty>Nenhum produto encontrado.</Empty> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr>
                <th className="no-print w-8"><input type="checkbox" className="accent-gold-500" checked={sel.length === data.length} onChange={(e) => setSel(e.target.checked ? data.map((d) => d.id) : [])} /></th>
                {h('name', 'Produto')}{h('sku', 'SKU')}<th>Categoria</th>{h('cost', 'Custo unit.', true)}{h('price', 'Preço de venda', true)}{h('profit', 'Lucro/un', true)}{h('margin', 'Margem', true)}
              </tr></thead>
              <tbody>{data.map((p) => (
                <tr key={p.id}>
                  <td className="no-print"><input type="checkbox" className="accent-gold-500" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} /></td>
                  <td><Link to={`/produtos/${p.id}`} className="font-medium hover:text-gold-700">{p.name}</Link>
                    {p.manual_price !== null && <span className="ml-2"><Badge tone="gold">manual</Badge></span>}
                    {p.pricing_error && <div className="flex items-center gap-1 text-xs text-red-700"><AlertTriangle size={12} />{p.pricing_error}</div>}</td>
                  <td className="text-muted">{p.sku}</td>
                  <td className="text-muted">{catName(p.category_id)}</td>
                  <td className="num">{formatBRL(p.unit_cost)}</td>
                  <td className="num font-semibold text-gold-700">{formatBRL(p.sale_price)}</td>
                  <td className={`num ${Number(p.unit_profit) < 0 ? 'text-red-700' : ''}`}>{formatBRL(p.unit_profit)}</td>
                  <td className="num">{p.real_margin !== null && Number(p.real_margin) < expected ? <span className="text-amber-700">{formatPct(p.real_margin)}</span> : formatPct(p.real_margin)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Margem = lucro ÷ preço de venda, já descontadas as despesas sobre a venda. Margens abaixo de {formatPct(expected, 0)} (definida em Configurações) aparecem em destaque.</p>
      </Card>
      {bulk && <BulkModal ids={sel} categoryId={cat} onClose={() => setBulk(false)} />}
    </>
  );
}
