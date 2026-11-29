import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Search, ImagePlus, AlertTriangle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories, useSuppliers, useUnits } from '../lib/hooks';
import { CALC_TYPES, type Material } from '../lib/types';
import { custoPorMetro, formatBRL, formatNum, tentarCusto, type TipoCalculo } from '../lib/pricing';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle, fieldError } from '../components/ui';

type Form = {
  name: string; sku: string; category_id: string; description: string; calc_type: TipoCalculo; unit_id: string;
  quantity_purchased: string; purchase_cost: string; cost_per_meter: string; pack_quantity: string; pack_cost: string;
  unit_cost_input: string; stock_min: string; supplier_id: string; notes: string; add_to_stock: boolean;
};
const empty: Form = {
  name: '', sku: '', category_id: '', description: '', calc_type: 'unidade', unit_id: '', quantity_purchased: '', purchase_cost: '',
  cost_per_meter: '', pack_quantity: '', pack_cost: '', unit_cost_input: '', stock_min: '', supplier_id: '', notes: '', add_to_stock: true,
};
const fromMaterial = (m: Material): Form => ({
  name: m.name, sku: m.sku, category_id: m.category_id?.toString() ?? '', description: m.description ?? '', calc_type: m.calc_type,
  unit_id: m.unit_id?.toString() ?? '', quantity_purchased: m.quantity_purchased ?? '', purchase_cost: m.purchase_cost ?? '',
  cost_per_meter: m.cost_per_meter ?? '', pack_quantity: m.pack_quantity ?? '', pack_cost: m.pack_cost ?? '', unit_cost_input: m.unit_cost_input ?? '',
  stock_min: m.stock_min ?? '', supplier_id: m.supplier_id?.toString() ?? '', notes: m.notes ?? '', add_to_stock: false,
});
const unitLabel = (m: Pick<Material, 'consumption_unit'>) => m.consumption_unit;

function MaterialForm({ initial, editing, onDone }: { initial: Form; editing: Material | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(initial);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewCm, setPreviewCm] = useState('45');
  const { data: cats } = useCategories();
  const { data: units } = useUnits();
  const { data: sups } = useSuppliers();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));

  const live = useMemo(() => tentarCusto({
    tipo_calculo: f.calc_type, custo_metro: f.cost_per_meter || null, qtd_pecas_pacote: f.pack_quantity || null, custo_pacote: f.pack_cost || null,
    custo_unitario: f.unit_cost_input || null, quantidade_adquirida: f.quantity_purchased || null, custo_compra: f.purchase_cost || null,
  }), [f]);
  const consumption = f.calc_type === 'metro' ? 'cm' : f.calc_type === 'personalizado' ? units?.find((u) => String(u.id) === f.unit_id)?.abbreviation ?? 'un' : 'peça';

  const save = useMutation({
    mutationFn: async () => {
      const body = { ...f, category_id: f.category_id || null, unit_id: f.unit_id || null, supplier_id: f.supplier_id || null };
      const m = editing ? await api.put<Material>(`/materials/${editing.id}`, body) : await api.post<Material>('/materials', body);
      if (photo) await api.upload(`/materials/${m.id}/photo`, 'photo', photo);
      return m;
    },
    onSuccess: () => {
      ['materials', 'products', 'dashboard', 'price-table', 'stock'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onDone();
    },
  });
  const err = save.error;

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" error={fieldError(err, 'name')}><Input value={f.name} onChange={(e) => set('name', e.target.value)} required /></Field>
        <Field label="Código SKU" error={fieldError(err, 'sku')}><Input value={f.sku} onChange={(e) => set('sku', e.target.value)} required /></Field>
        <Field label="Categoria">
          <Select value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
            <option value="">Sem categoria</option>
            {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Fornecedor">
          <Select value={f.supplier_id} onChange={(e) => set('supplier_id', e.target.value)}>
            <option value="">—</option>
            {sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </div>

      <div>
        <span className="label">Tipo de cálculo</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(CALC_TYPES) as TipoCalculo[]).map((t) => (
            <button type="button" key={t} onClick={() => set('calc_type', t)} className={`rounded-xl border px-3 py-2 text-sm transition ${f.calc_type === t ? 'border-gold-400 bg-gold-300/15 text-gold-700' : 'border-sand-200 bg-white hover:border-gold-300'}`}>
              {CALC_TYPES[t]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 rounded-xl bg-sand-50 p-3 sm:grid-cols-3">
        {f.calc_type === 'metro' && (<>
          <Field label="Custo por metro" error={fieldError(err, 'cost_per_meter')}><NumInput prefix="R$" value={f.cost_per_meter} onChange={(v) => set('cost_per_meter', v)} required /></Field>
          <Field label="Metros comprados" hint="Opcional: entra no estoque em cm"><NumInput suffix="m" value={f.quantity_purchased} onChange={(v) => set('quantity_purchased', v)} /></Field>
          <Field label="Simular comprimento"><NumInput suffix="cm" value={previewCm} onChange={setPreviewCm} /></Field>
        </>)}
        {f.calc_type === 'pacote' && (<>
          <Field label="Peças no pacote" error={fieldError(err, 'pack_quantity')}><NumInput value={f.pack_quantity} onChange={(v) => set('pack_quantity', v)} required /></Field>
          <Field label="Custo do pacote" error={fieldError(err, 'pack_cost')}><NumInput prefix="R$" value={f.pack_cost} onChange={(v) => set('pack_cost', v)} required /></Field>
          <Field label="Pacotes comprados"><NumInput value={f.quantity_purchased} onChange={(v) => set('quantity_purchased', v)} /></Field>
        </>)}
        {f.calc_type === 'unidade' && (<>
          <Field label="Quantidade comprada" error={fieldError(err, 'quantity_purchased')}><NumInput value={f.quantity_purchased} onChange={(v) => set('quantity_purchased', v)} /></Field>
          <Field label="Custo unitário" hint="Ou informe o custo total →"><NumInput prefix="R$" value={f.unit_cost_input} onChange={(v) => set('unit_cost_input', v)} /></Field>
          <Field label="Custo total da compra"><NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} disabled={!!f.unit_cost_input} /></Field>
        </>)}
        {f.calc_type === 'personalizado' && (<>
          <Field label="Unidade de medida" error={fieldError(err, 'unit_id')}>
            <Select value={f.unit_id} onChange={(e) => set('unit_id', e.target.value)} required>
              <option value="">Selecione</option>
              {units?.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.abbreviation})</option>)}
            </Select>
          </Field>
          <Field label="Quantidade" error={fieldError(err, 'quantity_purchased')}><NumInput value={f.quantity_purchased} onChange={(v) => set('quantity_purchased', v)} required /></Field>
          <Field label="Custo total"><NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} required /></Field>
        </>)}
        <div className="sm:col-span-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg bg-white px-3 py-2 text-sm">
          {live.ok ? (<>
            <span>Custo por {consumption}: <b className="tabular-nums">{formatBRL(live.v.toFixed(4))}</b>{live.v.lt(0.01) && live.v.gt(0) && <span className="text-muted"> ({live.v.toFixed(4)})</span>}</span>
            {f.calc_type === 'metro' && f.cost_per_meter && (
              <span className="text-gold-700">{formatNum(previewCm)} cm = <b className="tabular-nums">{formatBRL(custoPorMetro(f.cost_per_meter, previewCm || 0))}</b></span>
            )}
          </>) : <span className="text-muted">{live.erro}</span>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Estoque mínimo" hint={`Em ${consumption === 'peça' ? 'peças' : consumption}`}><NumInput value={f.stock_min} onChange={(v) => set('stock_min', v)} /></Field>
        <Field label="Foto (opcional)">
          <label className="input flex cursor-pointer items-center gap-2 text-muted"><ImagePlus size={16} />{photo?.name ?? 'Escolher imagem'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </label>
        </Field>
        <Field label="Descrição" className="sm:col-span-2"><Input value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Observações" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      {!editing && <Toggle checked={f.add_to_stock} onChange={(v) => set('add_to_stock', v)} label="Lançar a quantidade comprada como entrada no estoque" />}
      {err && <ErrorBox error={err} />}
      {editing && <p className="text-xs text-muted">Ao alterar o custo, os produtos que usam este material são recalculados automaticamente e o histórico é registrado.</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>Cancelar</button>
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar material'}</button>
      </div>
    </form>
  );
}

export default function Materials() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [modal, setModal] = useState<{ open: boolean; m: Material | null }>({ open: false, m: null });
  const { data: cats } = useCategories();
  const { data, isLoading } = useQuery({ queryKey: ['materials', search, cat], queryFn: () => api.get<Material[]>(`/materials${qs({ search, category_id: cat })}`) });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/materials/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['materials'] }),
    onError: (e: Error) => alert(e.message),
  });

  return (
    <>
      <PageHeader title="Materiais" subtitle="Correntes, componentes, peças e embalagens usados na fabricação"
        actions={<button className="btn-primary" onClick={() => setModal({ open: true, m: null })}><Plus size={16} /> Novo material</button>} />
      <Card>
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
                    <td><div className="flex items-center gap-3">
                      {m.photo_url ? <img src={m.photo_url} className="size-9 rounded-lg object-cover" alt="" /> : <div className="size-9 rounded-lg bg-sand-50" />}
                      <div><div className="font-medium">{m.name}</div><div className="text-xs text-muted">{m.sku}{m.supplier ? ` · ${m.supplier.name}` : ''}</div></div>
                    </div></td>
                    <td className="text-muted">{m.category?.name ?? '—'}</td>
                    <td><Badge>{CALC_TYPES[m.calc_type]}</Badge></td>
                    <td className="num">{formatBRL(m.unit_cost)} <span className="text-xs text-muted">/{unitLabel(m)}</span>
                      {m.calc_type === 'metro' && <div className="text-xs text-muted">{formatBRL(m.cost_per_meter)}/m</div>}</td>
                    <td className="num">{m.low_stock && <AlertTriangle size={14} className="mr-1 inline text-amber-600" />}{formatNum(m.stock_qty)} {unitLabel(m)}</td>
                    <td className="num">{formatBRL(m.stock_value)}</td>
                    <td className="whitespace-nowrap text-right">
                      <button className="btn-ghost p-2" aria-label="Editar" onClick={() => setModal({ open: true, m })}><Pencil size={16} /></button>
                      <button className="btn-danger p-2" aria-label="Excluir" onClick={() => confirm(`Excluir ${m.name}?`) && del.mutate(m.id)}><Trash2 size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* cartões (celular) */}
          <div className="space-y-2 md:hidden">
            {data.map((m) => (
              <button key={m.id} onClick={() => setModal({ open: true, m })} className="flex w-full items-center gap-3 rounded-xl border border-sand-100 p-3 text-left">
                {m.photo_url ? <img src={m.photo_url} className="size-12 rounded-lg object-cover" alt="" /> : <div className="size-12 rounded-lg bg-sand-50" />}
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
      </Card>
      <Modal open={modal.open} onClose={() => setModal({ open: false, m: null })} title={modal.m ? 'Editar material' : 'Novo material'} wide>
        <MaterialForm key={modal.m?.id ?? 'new'} initial={modal.m ? fromMaterial(modal.m) : empty} editing={modal.m} onDone={() => setModal({ open: false, m: null })} />
      </Modal>
    </>
  );
}
