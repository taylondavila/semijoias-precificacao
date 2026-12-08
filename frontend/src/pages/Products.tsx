import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, AlertTriangle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories } from '../lib/hooks';
import type { Product } from '../lib/types';
import { formatQty } from '../lib/stockUnits';
import { formatBRL, formatPct } from '../lib/pricing';
import { Badge, Card, Empty, Input, PageHeader, Select, Spinner } from '../components/ui';

export default function Products() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [type, setType] = useState('');
  const { data: cats } = useCategories();
  const { data, isLoading } = useQuery({ queryKey: ['products', search, cat, type], queryFn: () => api.get<Product[]>(`/products${qs({ search, category_id: cat, type })}`) });

  return (
    <>
      <PageHeader title="Montagem de produtos" subtitle="Monte suas peças com os materiais cadastrados e veja custo, preço e lucro"
        actions={<Link to="/produtos/novo" className="btn-primary"><Plus size={16} /> Novo produto</Link>} />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_200px_160px]">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input className="pl-9" placeholder="Buscar por nome ou SKU" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos os tipos</option><option value="montado">Montados</option><option value="revenda">Revenda</option>
          </Select>
        </div>
        {isLoading ? <Spinner /> : !data?.length ? <Empty>Nenhum produto ainda. Clique em "Novo produto" para montar a primeira peça.</Empty> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((p) => (
              <button key={p.id} onClick={() => nav(`/produtos/${p.id}`)} className="card flex gap-3 p-3 text-left transition hover:border-gold-300">
                {p.photo_url ? <img src={p.photo_url} className="size-20 rounded-xl object-cover" alt="" /> : <div className="size-20 shrink-0 rounded-xl bg-gradient-to-br from-sand-50 to-gold-300/20" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="truncate font-medium">{p.name}</div>
                    {p.pricing_error ? <AlertTriangle size={16} className="shrink-0 text-red-600" /> : null}
                  </div>
                  <div className="text-xs text-muted">{p.sku} · {p.category?.name ?? 'Sem categoria'}</div>
                  <div className="mt-2 flex items-end justify-between">
                    <div className="text-xs text-muted">Custo {formatBRL(p.unit_cost)}<br />Estoque {formatQty(p.stock_qty, p.stock_unit)}</div>
                    <div className="text-right">
                      <div className="font-bold text-xl font-semibold text-gold-700 tabular-nums">{formatBRL(p.sale_price)}</div>
                      <div className="flex items-center justify-end gap-1 text-xs">
                        {p.manual_price !== null && <Badge tone="gold">manual</Badge>}
                        <span className="text-muted">margem {formatPct(p.real_margin)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
