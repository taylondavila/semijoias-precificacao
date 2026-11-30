import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, ImagePlus, Check } from 'lucide-react';
import { api } from '../lib/api';
import { useCategories, useExpenses, useSettings, useSuppliers, useUnits } from '../lib/hooks';
import { EXPENSE_TYPES, type Coupon, type Settings } from '../lib/types';
import { useQuery } from '@tanstack/react-query';
import { formatBRL, formatPct, type MetodoLucro } from '../lib/pricing';
import OnlineStoreSettings from '../components/OnlineStoreSettings';
import StoreBanners from '../components/StoreBanners';
import { DraftNotice } from '../components/DraftNotice';
import { loadDraft, useAutosave } from '../lib/draft';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, NumInput, PageHeader, Select, Spinner, Toggle, fieldError } from '../components/ui';

/** Data (AAAA-MM-DD) no horário de Brasília. */
const brtDay = (v?: string | null) => (v ? new Date(v).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : '');

function StoreSettings() {
  const qc = useQueryClient();
  const { data } = useSettings();
  const [f, setF] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const autosave = useAutosave('configuracoes', f, data ?? null);
  useEffect(() => {
    if (!data || f) return;
    const d = loadDraft<Partial<Settings>>('configuracoes');
    setF(d ? { ...data, ...d.data, logo_url: data.logo_url } : data);
    setRestoredAt(d?.savedAt ?? null);
  }, [data, f]);
  const discardDraft = () => { autosave.clear(); setRestoredAt(null); if (data) setF(data); };
  const save = useMutation({
    mutationFn: () => api.put<Settings>('/settings', f),
    onSuccess: (s) => { autosave.clear(); qc.setQueryData(['settings'], s); setF(s); setRestoredAt(null); setSaved(true); setTimeout(() => setSaved(false), 2000); },
  });
  const logo = useMutation({
    mutationFn: (file: File) => api.upload<Settings>('/settings/logo', 'logo', file),
    onSuccess: (s) => { qc.setQueryData(['settings'], s); setF((cur) => (cur ? { ...cur, logo_url: s.logo_url } : cur)); },
  });
  if (!f) return <Spinner />;
  const err = save.error;
  return (
    <Card title="Loja e precificação padrão">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <DraftNotice restoredAt={restoredAt} savedAt={null} onDiscard={discardDraft} />
        <div className="flex items-center gap-4">
          {data?.logo_url ? <img src={data.logo_url} alt="Logo" className="size-16 rounded-full object-cover ring-1 ring-gold-300" /> : <div className="size-16 rounded-full bg-sand-50 ring-1 ring-sand-200" />}
          <label className="btn-outline cursor-pointer"><ImagePlus size={16} /> {logo.isPending ? 'Enviando…' : 'Logotipo'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && logo.mutate(e.target.files[0])} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome da loja" error={fieldError(err, 'store_name')}><Input value={f.store_name} onChange={(e) => setF({ ...f, store_name: e.target.value })} /></Field>
          <Field label="Moeda"><Select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}><option value="BRL">Real brasileiro (BRL)</option></Select></Field>
          <Field label="Método de precificação padrão">
            <Select value={f.default_method} onChange={(e) => setF({ ...f, default_method: e.target.value as MetodoLucro })}>
              <option value="markup">Markup (lucro sobre o custo)</option><option value="margem">Margem (lucro sobre a venda)</option>
            </Select>
          </Field>
          <Field label={f.default_method === 'markup' ? 'Markup padrão' : 'Margem padrão'} error={fieldError(err, 'default_rate')}><NumInput suffix="%" value={f.default_rate} onChange={(v) => setF({ ...f, default_rate: v })} /></Field>
          <Field label="Percentual de despesas padrão" hint="Referência para novas despesas sobre a venda" error={fieldError(err, 'default_expense_pct')}><NumInput suffix="%" value={f.default_expense_pct} onChange={(v) => setF({ ...f, default_expense_pct: v })} /></Field>
          <Field label="Margem mínima esperada" hint="Usada no relatório de margem abaixo do esperado" error={fieldError(err, 'expected_margin')}><NumInput suffix="%" value={f.expected_margin} onChange={(v) => setF({ ...f, expected_margin: v })} /></Field>
        </div>
        {err && !fieldError(err, 'default_rate') && <ErrorBox error={err} />}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <DraftNotice restoredAt={null} savedAt={autosave.savedAt} onDiscard={discardDraft} />
          <button className="btn-primary" disabled={save.isPending}>{saved ? <><Check size={16} /> Salvo</> : 'Salvar'}</button>
        </div>
      </form>
    </Card>
  );
}

/** Lista + modal genérico para cadastros simples. */
function SimpleCrud<T extends { id: number }>({ title, endpoint, queryKey, items, loading, columns, empty, renderForm, initial }: {
  title: string; endpoint: string; queryKey: string; items?: T[]; loading: boolean; columns: (i: T) => ReactNode; empty: string;
  renderForm: (v: Record<string, any>, set: (k: string, v: any) => void, err: unknown) => ReactNode; initial: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id?: number; v: Record<string, any> } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const save = useMutation({
    mutationFn: () => (editing?.id ? api.put(`${endpoint}/${editing.id}`, editing.v) : api.post(endpoint, editing?.v)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [queryKey] }); qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['price-table'] }); setEditing(null); },
  });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`${endpoint}/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [queryKey] }); qc.invalidateQueries({ queryKey: ['products'] }); },
    onError: (e: Error) => alert(e.message),
  });
  return (
    <Card title={title} actions={<button className="btn-outline" onClick={() => { save.reset(); setEditing({ v: { ...initial } }); }}><Plus size={16} /> Adicionar</button>}>
      {loading ? <Spinner /> : !items?.length ? <Empty>{empty}</Empty> : (
        <ul className="divide-y divide-sand-50">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">{columns(i)}</div>
              <div className="flex shrink-0">
                <button className="btn-ghost p-2" aria-label="Editar" onClick={() => { save.reset(); setEditing({ id: i.id, v: { ...i } }); }}><Pencil size={15} /></button>
                <button className="btn-danger p-2" aria-label="Excluir" onClick={() => confirm('Excluir?') && del.mutate(i.id)}><Trash2 size={15} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Editar` : `Adicionar`}>
        {editing && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            {renderForm(editing.v, (k, val) => setEditing({ ...editing, v: { ...editing.v, [k]: val } }), save.error)}
            {save.error ? <ErrorBox error={save.error} /> : null}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancelar</button><button className="btn-primary" disabled={save.isPending}>Salvar</button></div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

export default function SettingsPage() {
  const cats = useCategories();
  const units = useUnits();
  const sups = useSuppliers();
  const exps = useExpenses();
  const coupons = useQuery({ queryKey: ['coupons'], queryFn: () => api.get<Coupon[]>('/coupons') });
  const catType: Record<string, string> = { produto: 'Produtos', material: 'Materiais', ambos: 'Ambos' };

  return (
    <>
      <PageHeader title="Configurações" subtitle="Personalize a loja, categorias, unidades, fornecedores e despesas" />
      <div className="grid gap-4 xl:grid-cols-2">
        <OnlineStoreSettings />
        <StoreBanners />
        <StoreSettings />
        <SimpleCrud title="Cupons de desconto da loja" endpoint="/coupons" queryKey="coupons" items={coupons.data} loading={coupons.isLoading}
          empty="Nenhum cupom. Crie um código como BEMVINDA10 para usar na loja virtual."
          initial={{ code: '', type: 'percentual', value: '', min_subtotal: '', starts_at: '', ends_at: '', max_uses: '', active: true }}
          columns={(c) => (<div className="flex items-center justify-between gap-2">
            <div><div className="font-semibold tracking-wide">{c.code}</div>
              <div className="text-xs text-muted">{[c.min_subtotal ? `acima de ${formatBRL(c.min_subtotal)}` : null, c.ends_at ? `até ${new Date(c.ends_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : null, `${c.used_count}${c.max_uses ? `/${c.max_uses}` : ''} usos`].filter(Boolean).join(' · ')}</div></div>
            <Badge tone={c.active ? 'gold' : 'neutral'}>{c.type === 'percentual' ? `${formatPct(c.value, 0)} off` : `${formatBRL(c.value)} off`}{c.active ? '' : ' · inativo'}</Badge>
          </div>)}
          renderForm={(v, set, err) => (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="Código" error={fieldError(err, 'code')}><Input value={v.code} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} required /></Field>
            <Field label="Tipo"><Select value={v.type} onChange={(e) => set('type', e.target.value)}><option value="percentual">Percentual</option><option value="fixo">Valor fixo</option></Select></Field>
            <Field label="Desconto" error={fieldError(err, 'value')}><NumInput value={v.value ?? ''} onChange={(x) => set('value', x)} prefix={v.type === 'fixo' ? 'R$' : undefined} suffix={v.type === 'fixo' ? undefined : '%'} /></Field>
            <Field label="Compra mínima" error={fieldError(err, 'min_subtotal')}><NumInput prefix="R$" value={v.min_subtotal ?? ''} onChange={(x) => set('min_subtotal', x || null)} /></Field>
            <Field label="Válido de" error={fieldError(err, 'starts_at')}><Input type="date" value={brtDay(v.starts_at)} onChange={(e) => set('starts_at', e.target.value ? new Date(`${e.target.value}T00:00:00-03:00`).toISOString() : null)} /></Field>
            <Field label="até" error={fieldError(err, 'ends_at')}><Input type="date" value={brtDay(v.ends_at)} onChange={(e) => set('ends_at', e.target.value ? new Date(`${e.target.value}T23:59:59-03:00`).toISOString() : null)} /></Field>
            <Field label="Limite de usos" hint="Em branco, sem limite" error={fieldError(err, 'max_uses')}><NumInput value={v.max_uses == null ? '' : String(v.max_uses)} onChange={(x) => set('max_uses', x ? Number(x) : null)} /></Field>
            <div className="pt-6"><Toggle checked={!!v.active} onChange={(x) => set('active', x)} label="Cupom ativo" /></div>
          </div>)} />
        <SimpleCrud title="Despesas adicionais" endpoint="/expenses" queryKey="expenses" items={exps.data} loading={exps.isLoading}
          empty="Cadastre taxas de cartão, marketplace, impostos, embalagem, mão de obra…"
          initial={{ name: '', type: 'taxa_cartao', mode: 'percentual_venda', value: '', is_default: true }}
          columns={(e) => (<div className="flex items-center justify-between gap-2">
            <div><div className="font-medium">{e.name}</div><div className="text-xs text-muted">{EXPENSE_TYPES[e.type]}{e.is_default ? ' · aplicada por padrão em novos produtos' : ''}</div></div>
            <Badge tone={e.mode === 'fixo' ? 'neutral' : 'gold'}>{e.mode === 'fixo' ? `${formatBRL(e.value)} / un` : `${formatPct(e.value, 2)} da venda`}</Badge>
          </div>)}
          renderForm={(v, set, err) => (<>
            <Field label="Nome" error={fieldError(err, 'name')}><Input value={v.name} onChange={(e) => set('name', e.target.value)} required /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo"><Select value={v.type} onChange={(e) => set('type', e.target.value)}>{Object.entries(EXPENSE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Forma de cálculo"><Select value={v.mode} onChange={(e) => set('mode', e.target.value)}><option value="percentual_venda">Percentual sobre a venda</option><option value="fixo">Valor fixo por unidade</option></Select></Field>
            </div>
            <Field label="Valor" error={fieldError(err, 'value')} hint={v.mode === 'percentual_venda' ? 'Entra no divisor da fórmula de preço (não é somado ao custo)' : 'Somado ao custo de cada unidade'}>
              <NumInput value={v.value} onChange={(x) => set('value', x)} prefix={v.mode === 'fixo' ? 'R$' : undefined} suffix={v.mode === 'fixo' ? undefined : '%'} />
            </Field>
            <Toggle checked={!!v.is_default} onChange={(x) => set('is_default', x)} label="Aplicar automaticamente em novos produtos" />
          </>)} />
        <SimpleCrud title="Categorias" endpoint="/categories" queryKey="categories" items={cats.data} loading={cats.isLoading} empty="Nenhuma categoria."
          initial={{ name: '', type: 'produto', store_visible: true, store_position: 500 }}
          columns={(c) => <span className="flex items-center gap-2">{c.name} <Badge>{catType[c.type]}</Badge>{c.type !== 'material' && c.store_visible === false && <Badge>fora do menu da loja</Badge>}</span>}
          renderForm={(v, set, err) => (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" error={fieldError(err, 'name')}><Input value={v.name} onChange={(e) => set('name', e.target.value)} required /></Field>
            <Field label="Usada em"><Select value={v.type} onChange={(e) => set('type', e.target.value)}><option value="produto">Produtos</option><option value="material">Materiais</option><option value="ambos">Ambos</option></Select></Field>
            {v.type !== 'material' && (<>
              <Field label="Ordem no menu da loja" hint="Menor aparece primeiro" error={fieldError(err, 'store_position')}><NumInput value={String(v.store_position ?? 500)} onChange={(x) => set('store_position', Number(x) || 0)} /></Field>
              <div className="pt-6"><Toggle checked={v.store_visible !== false} onChange={(x) => set('store_visible', x)} label="Mostrar no menu da loja" /></div>
            </>)}
          </div>)} />
        <SimpleCrud title="Unidades de medida" endpoint="/units" queryKey="units" items={units.data} loading={units.isLoading} empty="Nenhuma unidade."
          initial={{ name: '', abbreviation: '' }}
          columns={(u) => <span>{u.name} <span className="text-muted">({u.abbreviation})</span></span>}
          renderForm={(v, set, err) => (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" error={fieldError(err, 'name')}><Input value={v.name} onChange={(e) => set('name', e.target.value)} required /></Field>
            <Field label="Sigla" error={fieldError(err, 'abbreviation')}><Input value={v.abbreviation} onChange={(e) => set('abbreviation', e.target.value)} required /></Field>
          </div>)} />
        <SimpleCrud title="Fornecedores" endpoint="/suppliers" queryKey="suppliers" items={sups.data} loading={sups.isLoading} empty="Nenhum fornecedor cadastrado."
          initial={{ name: '', contact: '', phone: '', email: '', notes: '' }}
          columns={(s) => <div><div className="font-medium">{s.name}</div><div className="text-xs text-muted">{[s.contact, s.phone, s.email].filter(Boolean).join(' · ')}</div></div>}
          renderForm={(v, set, err) => (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" error={fieldError(err, 'name')}><Input value={v.name} onChange={(e) => set('name', e.target.value)} required /></Field>
            <Field label="Contato"><Input value={v.contact ?? ''} onChange={(e) => set('contact', e.target.value)} /></Field>
            <Field label="Telefone / WhatsApp"><Input value={v.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
            <Field label="E-mail" error={fieldError(err, 'email')}><Input type="email" value={v.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
            <Field label="Observações" className="sm:col-span-2"><Input value={v.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></Field>
          </div>)} />
      </div>
    </>
  );
}
