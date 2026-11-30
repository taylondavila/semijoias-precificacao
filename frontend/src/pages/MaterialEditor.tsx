import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Box, Calculator, ChevronRight, Coins, Gem, Home, Info, Layers, Ruler, Save, Store, Tag, Upload, X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useCategories, useSuppliers, useUnits } from '../lib/hooks';
import { CALC_TYPES, type Material } from '../lib/types';
import { custoPorMetro, formatBRL, formatNum, tentarCusto, type TipoCalculo } from '../lib/pricing';
import { ErrorBox, Input, NumInput, PageHeader, Select, Spinner, Toggle, fieldError } from '../components/ui';
import { FormField, PanelTitle, WithIcon } from '../components/kit';
import { DraftNotice } from '../components/DraftNotice';
import { loadDraft, useAutosave } from '../lib/draft';

type Form = {
  name: string; sku: string; category_id: string; description: string; calc_type: TipoCalculo; unit_id: string;
  quantity_purchased: string; purchase_cost: string; cost_per_meter: string; pack_quantity: string; pack_cost: string;
  unit_cost_input: string; stock_min: string; supplier_id: string; notes: string; add_to_stock: boolean;
};
const empty: Form = {
  name: '', sku: '', category_id: '', description: '', calc_type: 'pacote', unit_id: '', quantity_purchased: '', purchase_cost: '',
  cost_per_meter: '', pack_quantity: '', pack_cost: '', unit_cost_input: '', stock_min: '', supplier_id: '', notes: '', add_to_stock: true,
};
const fromMaterial = (m: Material): Form => ({
  name: m.name, sku: m.sku, category_id: m.category_id?.toString() ?? '', description: m.description ?? '', calc_type: m.calc_type,
  unit_id: m.unit_id?.toString() ?? '', quantity_purchased: m.quantity_purchased ?? '', purchase_cost: m.purchase_cost ?? '',
  cost_per_meter: m.cost_per_meter ?? '', pack_quantity: m.pack_quantity ?? '', pack_cost: m.pack_cost ?? '', unit_cost_input: m.unit_cost_input ?? '',
  stock_min: m.stock_min ?? '', supplier_id: m.supplier_id?.toString() ?? '', notes: m.notes ?? '', add_to_stock: false,
});

const RAIL_TITLE: Record<TipoCalculo, [string, string]> = {
  pacote: ['Cálculo por Pacote', 'Divisão automática do custo por unidade.'],
  metro: ['Cálculo por Metro', 'Custo por centímetro a partir do preço do metro.'],
  unidade: ['Cálculo por Unidade', 'Custo de cada peça comprada avulsa.'],
  personalizado: ['Cálculo Personalizado', 'Custo pela unidade de medida que você escolher.'],
};
const HOW: Record<TipoCalculo, string> = {
  pacote: 'O custo do pacote é dividido pela quantidade de peças, calculando automaticamente o custo unitário.',
  metro: 'O preço do metro é dividido por 100 para obter o custo por cm. Na montagem, você informa quantos cm a peça usa.',
  unidade: 'Informe o custo de cada unidade, ou o custo total da compra e a quantidade comprada.',
  personalizado: 'O custo total é dividido pela quantidade comprada, na unidade de medida escolhida (g, ml, par etc.).',
};

function RailInput({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <label className="flex items-start gap-4 border-b border-sand-100 px-4 py-4 last:border-0">
      <span className="mt-0.5 text-[#c98a3b]">{icon}</span>
      <div className="min-w-0 flex-1">
        <span className="mb-2 block text-[17px] font-semibold">{label}</span>
        {children}
      </div>
    </label>
  );
}

function MaterialForm({ initial, editing }: { initial: Form; editing: Material | null }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  // Salvamento automático: o que foi preenchido fica guardado no navegador até salvar o material.
  const draftKey = `material:${editing?.id ?? 'novo'}`;
  const [restored] = useState(() => loadDraft<Partial<Form>>(draftKey));
  const [restoredAt, setRestoredAt] = useState<number | null>(restored?.savedAt ?? null);
  const [f, setF] = useState<Form>(() => (restored ? { ...initial, ...restored.data } : initial));
  const autosave = useAutosave(draftKey, f, initial);
  const discardDraft = () => { autosave.clear(); setRestoredAt(null); setF(initial); };
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewCm, setPreviewCm] = useState('45');
  const { data: cats } = useCategories();
  const { data: units } = useUnits();
  const { data: sups } = useSuppliers();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);
  const photoSrc = photoPreview ?? editing?.photo_url ?? null;

  const live = useMemo(() => tentarCusto({
    tipo_calculo: f.calc_type, custo_metro: f.cost_per_meter || null, qtd_pecas_pacote: f.pack_quantity || null, custo_pacote: f.pack_cost || null,
    custo_unitario: f.unit_cost_input || null, quantidade_adquirida: f.quantity_purchased || null, custo_compra: f.purchase_cost || null,
  }), [f]);
  const consumption = f.calc_type === 'metro' ? 'cm' : f.calc_type === 'personalizado' ? units?.find((u) => String(u.id) === f.unit_id)?.abbreviation ?? 'un' : 'peça';
  const formula = live.ok && f.calc_type === 'pacote' && f.pack_cost && f.pack_quantity
    ? <>{formatBRL(f.pack_cost)} ÷ {formatNum(f.pack_quantity)}<br />= {formatBRL(live.v.toFixed(4))}</>
    : live.ok && f.calc_type === 'metro' && f.cost_per_meter
      ? <>{formatNum(previewCm)} cm<br />= {formatBRL(custoPorMetro(f.cost_per_meter, previewCm || 0))}</>
      : null;

  const save = useMutation({
    mutationFn: async () => {
      const body = { ...f, category_id: f.category_id || null, unit_id: f.unit_id || null, supplier_id: f.supplier_id || null };
      const m = editing ? await api.put<Material>(`/materials/${editing.id}`, body) : await api.post<Material>('/materials', body);
      if (photo) await api.upload(`/materials/${m.id}/photo`, 'photo', photo);
      return m;
    },
    onSuccess: () => {
      autosave.clear();
      ['materials', 'material', 'products', 'dashboard', 'price-table', 'stock'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      nav('/materiais');
    },
  });
  const err = save.error;
  const qtyLabel = { pacote: 'Pacotes comprados', metro: 'Metros comprados', unidade: 'Quantidade adquirida', personalizado: 'Quantidade adquirida' }[f.calc_type];

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DraftNotice restoredAt={restoredAt} savedAt={null} onDiscard={discardDraft} note="Se você tinha escolhido uma foto, escolha de novo." className="mb-4" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_480px]">
        {/* Dados do material */}
        <section className="card p-4 sm:p-5">
          <div className="border-b border-sand-100 pb-4">
            <PanelTitle icon={<Box size={44} strokeWidth={1.4} />} size="lg" subtitle="Preencha as informações do material ou componente.">
              Dados do Material
            </PanelTitle>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_206px]">
            <div className="grid min-w-0 gap-4 sm:grid-cols-6">
              <FormField label="Nome do material" required error={fieldError(err, 'name')} className="sm:col-span-4">
                <Input value={f.name} onChange={(e) => set('name', e.target.value)} required placeholder="Ex.: Argola Dourada 20 mm" />
              </FormField>
              <FormField label="Código SKU" error={fieldError(err, 'sku')} className="sm:col-span-2">
                <Input value={f.sku} onChange={(e) => set('sku', e.target.value)} required placeholder="ARG-20-D" />
              </FormField>
              <FormField label="Categoria" className="sm:col-span-3">
                <WithIcon icon={<Tag size={20} strokeWidth={1.6} />}>
                  <Select className="pl-11" value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
                    <option value="">Sem categoria</option>
                    {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </WithIcon>
              </FormField>
              <FormField label="Tipo de cálculo" required className="sm:col-span-3">
                <WithIcon icon={<Calculator size={20} strokeWidth={1.6} />}>
                  <Select className="pl-11" value={f.calc_type} onChange={(e) => set('calc_type', e.target.value as TipoCalculo)}>
                    {(Object.keys(CALC_TYPES) as TipoCalculo[]).map((t) => <option key={t} value={t}>{CALC_TYPES[t]}</option>)}
                  </Select>
                </WithIcon>
              </FormField>
              <FormField label="Unidade de medida" required={f.calc_type === 'personalizado'} error={fieldError(err, 'unit_id')} className="sm:col-span-2">
                <WithIcon icon={<Layers size={20} strokeWidth={1.6} />}>
                  {f.calc_type === 'personalizado' ? (
                    <Select className="pl-11" value={f.unit_id} onChange={(e) => set('unit_id', e.target.value)} required>
                      <option value="">Selecione</option>
                      {units?.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.abbreviation})</option>)}
                    </Select>
                  ) : (
                    <Input className="pl-11" value={f.calc_type === 'metro' ? 'Centímetro (cm)' : 'Peça (un)'} disabled />
                  )}
                </WithIcon>
              </FormField>
              <FormField label={qtyLabel} required={f.calc_type === 'personalizado'} error={fieldError(err, 'quantity_purchased')} className="sm:col-span-2">
                <WithIcon icon={<Box size={20} strokeWidth={1.6} />}>
                  <NumInput className="pl-11" value={f.quantity_purchased} onChange={(v) => set('quantity_purchased', v)} suffix={f.calc_type === 'metro' ? 'm' : ''} />
                </WithIcon>
              </FormField>
              <FormField label="Estoque mínimo" hint={`Em ${consumption === 'peça' ? 'peças' : consumption}`} className="sm:col-span-2">
                <NumInput value={f.stock_min} onChange={(v) => set('stock_min', v)} />
              </FormField>
              <FormField label="Fornecedor" className="sm:col-span-6">
                <WithIcon icon={<Store size={20} strokeWidth={1.6} />}>
                  <Select className="pl-11" value={f.supplier_id} onChange={(e) => set('supplier_id', e.target.value)}>
                    <option value="">Sem fornecedor</option>
                    {sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </WithIcon>
              </FormField>
            </div>

            {/* Foto */}
            <div className="lg:border-l lg:border-sand-100 lg:pl-5">
              <span className="mb-1.5 block text-[15px] font-medium">Foto do material</span>
              <div className="relative h-56 overflow-hidden rounded-lg bg-gradient-to-br from-[#f6eee8] to-[#efe2d8]">
                {photoSrc ? <img src={photoSrc} alt="" className="size-full object-cover" /> : (
                  <div className="grid size-full place-items-center text-gold-400"><Gem size={44} strokeWidth={1.2} /></div>
                )}
                {photo && (
                  <button type="button" onClick={() => setPhoto(null)} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white shadow" aria-label="Remover foto escolhida">
                    <X size={16} strokeWidth={2.2} />
                  </button>
                )}
              </div>
              <label className="btn-outline mt-4 w-full cursor-pointer">
                <Upload size={18} /> {photoSrc ? 'Alterar foto' : 'Escolher foto'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
              </label>
              <p className="mt-2 text-center text-[13px] text-ink/70">JPG, PNG ou WEBP<br />(até 4 MB)</p>
            </div>

            <FormField label="Descrição" optional className="lg:col-span-2">
              <div className="relative">
                <textarea className="input min-h-24 resize-y pb-6" maxLength={500} value={f.description} onChange={(e) => set('description', e.target.value)} />
                <span className="pointer-events-none absolute bottom-2 right-3 text-xs text-ink/60">{f.description.length}/500</span>
              </div>
            </FormField>
            <FormField label="Observações" optional className="lg:col-span-2">
              <Input value={f.notes} onChange={(e) => set('notes', e.target.value)} />
            </FormField>
            {!editing && <div className="lg:col-span-2"><Toggle checked={f.add_to_stock} onChange={(v) => set('add_to_stock', v)} label="Lançar a quantidade comprada como entrada no estoque" /></div>}
          </div>
        </section>

        {/* Cálculo */}
        <aside className="card flex flex-col p-4 sm:p-5">
          <div className="border-b border-sand-100 pb-4">
            <PanelTitle icon={<Calculator size={40} strokeWidth={1.4} />} size="lg" subtitle={RAIL_TITLE[f.calc_type][1]}>{RAIL_TITLE[f.calc_type][0]}</PanelTitle>
          </div>
          <div className="mt-4 rounded-lg border border-sand-100 bg-white/60">
            {f.calc_type === 'pacote' && (<>
              <RailInput icon={<Box size={30} strokeWidth={1.5} />} label="Quantidade no pacote">
                <NumInput value={f.pack_quantity} onChange={(v) => set('pack_quantity', v)} suffix="peças" required />
                {fieldError(err, 'pack_quantity') && <p className="mt-1 text-xs text-bad">{fieldError(err, 'pack_quantity')}</p>}
              </RailInput>
              <RailInput icon={<Coins size={30} strokeWidth={1.5} />} label="Custo do pacote">
                <NumInput prefix="R$" value={f.pack_cost} onChange={(v) => set('pack_cost', v)} required />
              </RailInput>
            </>)}
            {f.calc_type === 'metro' && (<>
              <RailInput icon={<Coins size={30} strokeWidth={1.5} />} label="Custo por metro">
                <NumInput prefix="R$" value={f.cost_per_meter} onChange={(v) => set('cost_per_meter', v)} required />
              </RailInput>
              <RailInput icon={<Ruler size={30} strokeWidth={1.5} />} label="Simular comprimento">
                <NumInput value={previewCm} onChange={setPreviewCm} suffix="cm" />
              </RailInput>
            </>)}
            {f.calc_type === 'unidade' && (<>
              <RailInput icon={<Coins size={30} strokeWidth={1.5} />} label="Custo unitário">
                <NumInput prefix="R$" value={f.unit_cost_input} onChange={(v) => set('unit_cost_input', v)} />
              </RailInput>
              <RailInput icon={<Coins size={30} strokeWidth={1.5} />} label="Ou custo total da compra">
                <NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} disabled={!!f.unit_cost_input} />
              </RailInput>
            </>)}
            {f.calc_type === 'personalizado' && (
              <RailInput icon={<Coins size={30} strokeWidth={1.5} />} label="Custo total da compra">
                <NumInput prefix="R$" value={f.purchase_cost} onChange={(v) => set('purchase_cost', v)} required />
              </RailInput>
            )}
          </div>

          <div className="mt-5 flex items-center gap-4 rounded-lg bg-gradient-to-b from-[#ecf6df] to-[#e3f0d1] px-5 py-4">
            <Tag size={36} strokeWidth={1.6} className="shrink-0 text-good" />
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-semibold">Custo por {consumption === 'peça' ? 'unidade' : consumption}</div>
              <div className="text-[38px] font-bold leading-tight tracking-tight text-good tabular-nums">
                {live.ok ? formatBRL(live.v.toFixed(4)) : '—'}
              </div>
              {live.ok && live.v.lt(0.01) && live.v.gt(0) && <div className="text-xs text-muted">{live.v.toFixed(4)}</div>}
              {!live.ok && <div className="text-sm text-ink/70">{live.erro}</div>}
            </div>
            {formula && <div className="shrink-0 rounded-md bg-white/80 px-3 py-2 text-center text-[14px] tabular-nums">{formula}</div>}
          </div>

          <div className="mt-5 flex gap-3 rounded-lg bg-[#fbf1e1] px-4 py-4">
            <Info size={26} strokeWidth={1.7} className="shrink-0 text-[#c98a3b]" />
            <div>
              <div className="text-[18px] font-semibold">Como funciona?</div>
              <p className="mt-1 text-[14.5px] leading-snug">{HOW[f.calc_type]}</p>
            </div>
          </div>
          {editing && <p className="mt-4 text-xs text-muted">Ao alterar o custo, os produtos que usam este material são recalculados automaticamente e o histórico é registrado.</p>}
        </aside>
      </div>

      {err && <div className="mt-4"><ErrorBox error={err} /></div>}
      <div className="mt-6 flex flex-wrap justify-center gap-5">
        <Link to="/materiais" onClick={autosave.clear} className="btn h-14 w-52 border border-sand-200 bg-white text-[19px] shadow-sm hover:bg-sand-50"><X size={22} /> Cancelar</Link>
        <button className="btn-primary h-14 w-72 text-[19px]" disabled={save.isPending}><Save size={22} /> {save.isPending ? 'Salvando…' : 'Salvar material'}</button>
      </div>
      <DraftNotice restoredAt={null} savedAt={autosave.savedAt} onDiscard={discardDraft} className="mt-3 justify-center" />
    </form>
  );
}

export default function MaterialEditor() {
  const { id } = useParams();
  const isNew = !id;
  const { data: material, isLoading } = useQuery({ queryKey: ['material', id], queryFn: () => api.get<Material>(`/materials/${id}`), enabled: !isNew });

  return (
    <>
      <PageHeader title="Cadastro de Materiais" subtitle="Cadastre materiais e componentes para utilização na precificação." />
      <nav className="card mb-5 flex items-center gap-3 px-5 py-3 text-[15px]" aria-label="Navegação">
        <Link to="/" className="text-[#c98a3b]" aria-label="Início"><Home size={20} strokeWidth={1.7} /></Link>
        <ChevronRight size={16} className="text-ink/50" />
        <Link to="/materiais" className="hover:text-gold-700">Materiais</Link>
        <ChevronRight size={16} className="text-ink/50" />
        <span className="font-medium">{isNew ? 'Novo Cadastro' : material?.name ?? 'Editar'}</span>
      </nav>
      {!isNew && (isLoading || !material) ? <Spinner /> : (
        <MaterialForm key={material?.id ?? 'new'} initial={material ? fromMaterial(material) : empty} editing={material ?? null} />
      )}
    </>
  );
}
