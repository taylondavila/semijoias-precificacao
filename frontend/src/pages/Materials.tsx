import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Search, AlertTriangle, Gem } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories } from '../lib/hooks';
import { CALC_TYPES, type Material } from '../lib/types';
import { formatBRL, formatNum } from '../lib/pricing';
import { Badge, Empty, Input, PageHeader, Select, Spinner } from '../components/ui';
import { CategoryChip, PanelTitle, Thumb } from '../components/kit';

const unitLabel = (m: Pick<Material, 'consumption_unit'>) => m.consumption_unit;

export default function Materials() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const nav = useNavigate();
  const { data: cats } = useCategories();
  const { data, isLoading } = useQuery({ queryKey: ['materials', search, cat], queryFn: () => api.get<Material[]>(`/materials${qs({ search, category_id: cat })}`) });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/materials/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['materials'] }),
    onError: (e: Error) => alert(e.message),
  });

  return (
    <>
      <PageHeader title="Materiais" subtitle="Correntes, componentes, peças e embalagens usados na fabricação" />
      <section className="card p-4 sm:p-5">
        <PanelTitle icon={<Gem size={26} strokeWidth={1.5} />} subtitle="Custo por unidade de consumo, estoque e valor parado"
          right={<Link to="/materiais/novo" className="btn-primary"><Plus size={16} /> Novo material</Link>}>Materiais cadastrados</PanelTitle>
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_220px]">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input className="pl-9" placeholder="Buscar por nome ou SKU" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        {isLoading ? <Spinner /> : !data?.length ? <Empty>Nenhum material cadastrado. Comece pelo botão "Novo material".</Empty> : (<>
          {/* tabela (tablet/desktop) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="table">
              <thead><tr><th>Material</th><th>Categoria</th><th>Tipo</th><th className="num">Custo unitário</th><th className="num">Estoque</th><th className="num">Valor em estoque</th><th></th></tr></thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.id}>
                    <td><Link to={`/materiais/${m.id}`} className="flex items-center gap-3 hover:text-gold-700">
                      <Thumb src={m.photo_url} className="h-10 w-16" />
                      <div><div className="font-medium">{m.name}</div><div className="text-xs text-muted">{m.sku}{m.supplier ? ` · ${m.supplier.name}` : ''}</div></div>
                    </Link></td>
                    <td>{m.category ? <CategoryChip>{m.category.name}</CategoryChip> : <span className="text-muted">—</span>}</td>
                    <td><Badge>{CALC_TYPES[m.calc_type]}</Badge></td>
                    <td className="num">{formatBRL(m.unit_cost)} <span className="text-xs text-muted">/{unitLabel(m)}</span>
                      {m.calc_type === 'metro' && <div className="text-xs text-muted">{formatBRL(m.cost_per_meter)}/m</div>}</td>
                    <td className="num">{m.low_stock && <AlertTriangle size={14} className="mr-1 inline text-amber-600" />}{formatNum(m.stock_qty)} {unitLabel(m)}</td>
                    <td className="num">{formatBRL(m.stock_value)}</td>
                    <td className="whitespace-nowrap text-right">
                      <Link className="btn-ghost p-2" aria-label="Editar" to={`/materiais/${m.id}`}><Pencil size={17} /></Link>
                      <button className="btn-danger p-2" aria-label="Excluir" onClick={() => confirm(`Excluir ${m.name}?`) && del.mutate(m.id)}><Trash2 size={17} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* cartões (celular) */}
          <div className="space-y-2 md:hidden">
            {data.map((m) => (
              <button key={m.id} onClick={() => nav(`/materiais/${m.id}`)} className="flex w-full items-center gap-3 rounded-lg border border-sand-100 bg-white/50 p-3 text-left">
                <Thumb src={m.photo_url} className="size-12" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{m.name}</div>
                  <div className="text-xs text-muted">{m.sku} · {CALC_TYPES[m.calc_type]}</div>
                  <div className="text-xs">{m.low_stock && <AlertTriangle size={12} className="mr-1 inline text-amber-600" />}Estoque: {formatNum(m.stock_qty)} {unitLabel(m)}</div>
                </div>
                <div className="text-right font-medium tabular-nums">{formatBRL(m.unit_cost)}<div className="text-xs font-normal text-muted">/{unitLabel(m)}</div></div>
              </button>
            ))}
          </div>
        </>)}
      </section>
    </>
  );
}
