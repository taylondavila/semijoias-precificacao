import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Smartphone, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { AdminBanner } from '../lib/types';
import { Badge, Card, Empty, ErrorBox, Field, Input, Modal, Spinner, Toggle, fieldError } from './ui';

const KEY = ['banners'];
const MAX = 10;

/** ISO do servidor → valor do campo datetime-local (horário deste navegador). */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);
const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function status(b: AdminBanner): { label: string; tone: 'good' | 'warn' | 'neutral' | 'bad' } {
  const now = Date.now();
  if (!b.active) return { label: 'Desativado', tone: 'neutral' };
  if (b.ends_at && new Date(b.ends_at).getTime() <= now) return { label: 'Encerrado', tone: 'bad' };
  if (b.starts_at && new Date(b.starts_at).getTime() > now) return { label: `Começa ${fmt(b.starts_at)}`, tone: 'warn' };
  return { label: b.ends_at ? `No ar até ${fmt(b.ends_at)}` : 'No ar', tone: 'good' };
}

interface Form { title: string; highlight: string; subtitle: string; button_label: string; link: string; starts_at: string; ends_at: string; active: boolean }
const empty: Form = { title: '', highlight: '', subtitle: '', button_label: '', link: '', starts_at: '', ends_at: '', active: true };
const fromBanner = (b: AdminBanner): Form => ({
  title: b.title ?? '', highlight: b.highlight ?? '', subtitle: b.subtitle ?? '', button_label: b.button_label ?? '', link: b.link ?? '',
  starts_at: toLocal(b.starts_at), ends_at: toLocal(b.ends_at), active: b.active,
});

function ImagePick({ label, hint, url, onPick, onRemove, busy, error }: {
  label: string; hint: string; url: string | null; onPick: (f: File) => void; onRemove?: () => void; busy?: boolean; error?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        {url ? <img src={url} alt="" className="h-16 w-28 shrink-0 rounded-md bg-sand-50 object-cover" />
          : <span className="grid h-16 w-28 shrink-0 place-items-center rounded-md border border-dashed border-sand-200 text-muted"><ImagePlus size={18} /></span>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-outline text-sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Enviando…' : url ? 'Trocar imagem' : 'Escolher imagem'}</button>
          {url && onRemove && <button type="button" className="btn-ghost text-sm" disabled={busy} onClick={onRemove}>Remover</button>}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">{hint}</p>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onPick(file); }} />
    </div>
  );
}

function BannerModal({ banner, onClose }: { banner: AdminBanner | null | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const isNew = banner === 'new';
  const current = isNew ? null : banner;
  const [f, setF] = useState<Form>(current ? fromBanner(current) : empty);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setF({ ...f, ...patch });
  const refresh = (b?: AdminBanner) => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ['store', 'home'] });
    return b;
  };

  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, starts_at: toIso(f.starts_at), ends_at: toIso(f.ends_at) };
      if (current) return api.put<AdminBanner>(`/banners/${current.id}`, body);
      const fd = new FormData();
      if (file) fd.append('image', file);
      Object.entries(body).forEach(([k, v]) => fd.append(k, typeof v === 'boolean' ? (v ? '1' : '0') : v ?? ''));
      return api.post<AdminBanner>('/banners', fd);
    },
    onSuccess: (b) => { refresh(b); onClose(); },
  });
  const image = useMutation({
    mutationFn: ({ variant, file: img, remove }: { variant: 'desktop' | 'mobile'; file?: File; remove?: boolean }) => {
      const fd = new FormData();
      fd.append('variant', variant);
      if (img) fd.append('image', img);
      if (remove) fd.append('remove', '1');
      return api.post<AdminBanner>(`/banners/${current!.id}/image`, fd);
    },
    onSuccess: (b) => refresh(b),
  });
  const live = current ? (qc.getQueryData<AdminBanner[]>(KEY)?.find((b) => b.id === current.id) ?? current) : null;
  const err = save.error;
  const imgErr = fieldError(image.error, 'image') ?? (image.error && !fieldError(image.error, 'image') ? image.error.message : undefined);

  return (
    <Modal open onClose={onClose} title={isNew ? 'Novo banner' : 'Editar banner'} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {isNew ? (
            <ImagePick label="Imagem (computador)" hint="JPG, PNG ou WebP até 4 MB. Ideal: 1920 × 600 px." url={preview}
              error={fieldError(err, 'image')}
              onPick={(img) => { setFile(img); setPreview(URL.createObjectURL(img)); }} />
          ) : (
            <>
              <ImagePick label="Imagem (computador)" hint="Ideal: 1920 × 600 px." url={live!.image_url} busy={image.isPending && image.variables?.variant === 'desktop'}
                error={image.variables?.variant === 'desktop' ? imgErr : undefined}
                onPick={(img) => image.mutate({ variant: 'desktop', file: img })} />
              <ImagePick label="Versão para celular (opcional)" hint="Ideal: 800 × 1000 px. Sem ela, o celular usa a imagem do computador." url={live!.mobile_image_url}
                busy={image.isPending && image.variables?.variant === 'mobile'} error={image.variables?.variant === 'mobile' ? imgErr : undefined}
                onPick={(img) => image.mutate({ variant: 'mobile', file: img })} onRemove={() => image.mutate({ variant: 'mobile', remove: true })} />
            </>
          )}
        </div>

        <div>
          <span className="label">Texto sobre a imagem (opcional)</span>
          <p className="mb-2 text-xs text-muted">Se a arte já tem o texto, deixe em branco: o banner inteiro vira um link.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Título" error={fieldError(err, 'title')}><Input value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></Field>
            <Field label="Destaque (em dourado)" error={fieldError(err, 'highlight')}><Input value={f.highlight} maxLength={40} onChange={(e) => set({ highlight: e.target.value })} /></Field>
            <Field label="Texto de apoio" className="sm:col-span-2" error={fieldError(err, 'subtitle')}><Input value={f.subtitle} maxLength={160} onChange={(e) => set({ subtitle: e.target.value })} /></Field>
            <Field label="Link" hint="Ex.: /loja/categoria/colares (página da sua loja) ou https://…" error={fieldError(err, 'link')}><Input value={f.link} maxLength={200} placeholder="/loja/produtos" onChange={(e) => set({ link: e.target.value.trim() })} /></Field>
            <Field label="Texto do botão" hint="Aparece quando há título e link" error={fieldError(err, 'button_label')}><Input value={f.button_label} maxLength={30} placeholder="Comprar Agora" onChange={(e) => set({ button_label: e.target.value })} /></Field>
          </div>
        </div>

        <div>
          <span className="label">Período (opcional)</span>
          <p className="mb-2 text-xs text-muted">Use para campanhas como Dia das Mães ou Black Friday: o banner entra e sai do ar sozinho.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Começa em" error={fieldError(err, 'starts_at')}><Input type="datetime-local" value={f.starts_at} onChange={(e) => set({ starts_at: e.target.value })} /></Field>
            <Field label="Termina em" error={fieldError(err, 'ends_at')}><Input type="datetime-local" value={f.ends_at} onChange={(e) => set({ ends_at: e.target.value })} /></Field>
          </div>
        </div>
        <Toggle checked={f.active} onChange={(v) => set({ active: v })} label="Banner ativo" />

        {err && !fieldError(err, 'image') && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={save.isPending || (isNew && !file)}>{save.isPending ? 'Salvando…' : isNew ? 'Criar banner' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Banners da página inicial da loja: imagens em carrossel, com ordem e período. */
export default function StoreBanners({ className = '' }: { className?: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: () => api.get<AdminBanner[]>('/banners') });
  const [editing, setEditing] = useState<AdminBanner | 'new' | null>(null);
  const done = (list?: AdminBanner[]) => {
    if (list) qc.setQueryData(KEY, list);
    else qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ['store', 'home'] });
  };
  const reorder = useMutation({ mutationFn: (ids: number[]) => api.put<AdminBanner[]>('/banners/reorder', { ids }), onSuccess: done });
  const toggle = useMutation({ mutationFn: (b: AdminBanner) => api.put<AdminBanner>(`/banners/${b.id}`, { active: !b.active }), onSuccess: () => done() });
  const remove = useMutation({ mutationFn: (id: number) => api.del<void>(`/banners/${id}`), onSuccess: () => done() });
  const list = data ?? [];
  const move = (i: number, d: -1 | 1) => {
    const ids = list.map((b) => b.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    qc.setQueryData(KEY, ids.map((id) => list.find((b) => b.id === id)!));
    reorder.mutate(ids);
  };

  return (
    <Card title="Banners da página inicial" className={className}
      description="Os banners no ar passam sozinhos no topo da loja, na ordem abaixo. Sem nenhum banner no ar, aparece o banner padrão."
      actions={list.length < MAX && <button type="button" className="btn-primary whitespace-nowrap text-sm" onClick={() => setEditing('new')}><Plus size={16} /> Novo banner</button>}>
      {isLoading ? <Spinner /> : !list.length ? (
        <Empty>Nenhum banner ainda. Crie um com a foto de uma coleção ou campanha.</Empty>
      ) : (
        <ul className="divide-y divide-sand-100">
          {list.map((b, i) => {
            const st = status(b);
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="flex flex-col">
                  <button type="button" className="btn-ghost p-1" aria-label="Subir" disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                  <button type="button" className="btn-ghost p-1" aria-label="Descer" disabled={i === list.length - 1 || reorder.isPending} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                </div>
                <img src={b.image_url} alt="" className="h-14 w-32 shrink-0 rounded-md bg-sand-50 object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{[b.title, b.highlight].filter(Boolean).join(' ') || <span className="text-muted">Só imagem</span>}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {b.mobile_image_url && <span className="inline-flex items-center gap-1"><Smartphone size={12} /> versão celular</span>}
                    {b.link && <span className="truncate">→ {b.link}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Toggle checked={b.active} onChange={() => toggle.mutate(b)} label={<span className="sr-only">Ativo</span>} />
                  <button type="button" className="btn-ghost p-2" aria-label="Editar" onClick={() => setEditing(b)}><Pencil size={15} /></button>
                  <button type="button" className="btn-danger p-2" aria-label="Remover"
                    onClick={() => window.confirm('Remover este banner? A imagem também será apagada.') && remove.mutate(b.id)}><Trash2 size={15} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {list.length >= MAX && <p className="mt-2 text-xs text-muted">Limite de {MAX} banners. Remova um para criar outro.</p>}
      {(reorder.error || toggle.error || remove.error) && <ErrorBox error={reorder.error || toggle.error || remove.error} />}
      {editing && <BannerModal key={editing === 'new' ? 'new' : editing.id} banner={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
