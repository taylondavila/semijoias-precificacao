import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store, ImagePlus, Trash2, ArrowLeft, ArrowRight, ExternalLink, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { storeLink, type Product, type ProductImage, type StoreSettingsAdmin } from '../lib/types';
import { formatBRL } from '../lib/pricing';
import { ErrorBox, Input, NumInput, Toggle, fieldError } from './ui';
import { FormField, PanelTitle } from './kit';

export type StoreForm = {
  store_active: boolean; featured: boolean; allow_preorder: boolean; slug: string; promo_price: string; promo_starts_at: string;
  promo_ends_at: string; material_finish: string; dimensions: string; weight_grams: string; warranty: string; seo_title: string; seo_description: string;
};

// Datas da promoção no horário de Brasília; a API guarda em UTC.
const TZ = 'America/Sao_Paulo';
const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString('sv-SE', { timeZone: TZ }) : '');
const brt = (d: string, time: string) => new Date(`${d}T${time}-03:00`).toISOString();

export function storeFormFrom(p?: Product | null): StoreForm {
  return {
    store_active: !!p?.store_active, featured: !!p?.featured, allow_preorder: !!p?.allow_preorder, slug: p?.slug ?? '',
    promo_price: p?.promo_price ?? '', promo_starts_at: day(p?.promo_starts_at), promo_ends_at: day(p?.promo_ends_at),
    material_finish: p?.material_finish ?? '', dimensions: p?.dimensions ?? '', weight_grams: p?.weight_grams != null ? String(p.weight_grams) : '',
    warranty: p?.warranty ?? '', seo_title: p?.seo_title ?? '', seo_description: p?.seo_description ?? '',
  };
}

/** Campos enviados à API. Datas: início às 00:00 e fim às 23:59 do dia escolhido, horário de Brasília. */
export function storeBody(s: StoreForm) {
  return {
    store_active: s.store_active, featured: s.featured, allow_preorder: s.allow_preorder, slug: s.slug || null,
    promo_price: s.promo_price || null, promo_starts_at: s.promo_starts_at ? brt(s.promo_starts_at, '00:00:00') : null,
    promo_ends_at: s.promo_ends_at ? brt(s.promo_ends_at, '23:59:59') : null, material_finish: s.material_finish || null,
    dimensions: s.dimensions || null, weight_grams: s.weight_grams || null, warranty: s.warranty || null,
    seo_title: s.seo_title || null, seo_description: s.seo_description || null,
  };
}

function Gallery({ product }: { product: Product }) {
  const qc = useQueryClient();
  const images = product.images ?? [];
  const refresh = (imgs: ProductImage[]) => qc.setQueryData<Product>(['product', String(product.id)], (p) => (p ? { ...p, images: imgs } : p));
  const upload = useMutation({
    mutationFn: (files: File[]) => {
      const fd = new FormData();
      files.forEach((f) => fd.append('images[]', f));
      return api.post<ProductImage[]>(`/products/${product.id}/images`, fd);
    },
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.del<ProductImage[]>(`/products/${product.id}/images/${id}`), onSuccess: refresh });
  const move = useMutation({
    mutationFn: async ({ i, dir }: { i: number; dir: -1 | 1 }) => {
      const order = [...images];
      const j = i + dir;
      [order[i], order[j]] = [order[j], order[i]];
      let last: ProductImage[] = images;
      for (const [pos, img] of order.entries()) {
        if (img.position !== pos) last = await api.put<ProductImage[]>(`/products/${product.id}/images/${img.id}`, { position: pos });
      }
      return last;
    },
    onSuccess: refresh,
  });
  const err = upload.error ?? remove.error ?? move.error;
  return (
    <div className="sm:col-span-2">
      <span className="label">Galeria de fotos da loja</span>
      <p className="mb-2 text-xs text-muted">A foto principal do produto aparece primeiro. Adicione até 20 fotos extras (JPG, PNG ou WebP, até 4 MB cada).</p>
      <div className="flex flex-wrap gap-3">
        {images.map((img, i) => (
          <div key={img.id} className="group relative size-24 overflow-hidden rounded-lg bg-[#f6eee8] ring-1 ring-sand-200">
            <img src={img.url} alt={img.alt ?? ''} className="size-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-white/85 px-1 py-0.5">
              <button type="button" disabled={i === 0 || move.isPending} aria-label="Mover para a esquerda" className="p-1 disabled:opacity-30" onClick={() => move.mutate({ i, dir: -1 })}><ArrowLeft size={14} /></button>
              <button type="button" aria-label="Remover foto" className="p-1 text-bad" onClick={() => confirm('Remover esta foto?') && remove.mutate(img.id)}><Trash2 size={14} /></button>
              <button type="button" disabled={i === images.length - 1 || move.isPending} aria-label="Mover para a direita" className="p-1 disabled:opacity-30" onClick={() => move.mutate({ i, dir: 1 })}><ArrowRight size={14} /></button>
            </div>
          </div>
        ))}
        <label className="grid size-24 cursor-pointer place-items-center rounded-lg border border-dashed border-gold-300 text-center text-xs text-gold-700 hover:bg-sand-50">
          <span className="grid place-items-center gap-1"><ImagePlus size={22} strokeWidth={1.5} />{upload.isPending ? 'Enviando…' : 'Adicionar'}</span>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden"
            onChange={(e) => { const fs = Array.from(e.target.files ?? []).slice(0, 8); if (fs.length) upload.mutate(fs); e.target.value = ''; }} />
        </label>
      </div>
      {err && <div className="mt-2"><ErrorBox error={err} /></div>}
    </div>
  );
}

export function StoreProductPanel({ value: s, onChange, error, product, salePrice }: {
  value: StoreForm; onChange: (s: StoreForm) => void; error: unknown; product?: Product | null; salePrice?: string | null;
}) {
  const [open, setOpen] = useState(s.store_active);
  const set = <K extends keyof StoreForm>(k: K, v: StoreForm[K]) => onChange({ ...s, [k]: v });
  const promoNum = Number(s.promo_price);
  const saleNum = Number(salePrice);
  const pct = promoNum > 0 && saleNum > 0 && promoNum < saleNum ? Math.round((1 - promoNum / saleNum) * 100) : null;
  const shown = open || s.store_active;
  const { data: store } = useQuery({ queryKey: ['store-settings'], queryFn: () => api.get<StoreSettingsAdmin>('/settings/store') });

  return (
    <section className="card p-4 sm:p-5">
      <PanelTitle icon={<Store size={24} strokeWidth={1.6} />} subtitle="Como este produto aparece para as clientes. Custo e margem nunca são exibidos na loja."
        right={product?.store_active && product.slug ? (
          <a href={storeLink(store, `/produto/${product.slug}`)} target="_blank" rel="noreferrer" className="btn-ghost text-sm"><ExternalLink size={15} /> Ver na loja</a>
        ) : undefined}>
        Loja virtual
      </PanelTitle>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Toggle checked={s.store_active} onChange={(v) => { set('store_active', v); if (v) setOpen(true); }} label="Publicar na loja" />
        <Toggle checked={s.featured} onChange={(v) => set('featured', v)} label="Mostrar em Destaques" />
        <Toggle checked={s.allow_preorder} onChange={(v) => set('allow_preorder', v)} label="Aceitar encomenda sem estoque" />
      </div>
      {product?.store_visibility && (product.store_active || s.store_active) && (
        product.store_visibility.visible ? (
          <div className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium text-green-800"><CheckCircle2 size={16} /> Aparecendo na loja</div>
            {product.store_visibility.notes.map((n) => <p key={n} className="mt-1 pl-6 text-xs text-muted">{n}</p>)}
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium text-amber-900"><AlertTriangle size={16} /> Ainda não aparece na loja</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-10 text-xs text-ink/80">
              {product.store_visibility.issues.map((n) => <li key={n}>{n}</li>)}
            </ul>
            {product.store_visibility.notes.map((n) => <p key={n} className="mt-1 pl-6 text-xs text-muted">{n}</p>)}
          </div>
        )
      )}
      {!shown ? (
        <button type="button" className="mt-3 text-sm text-gold-700 underline" onClick={() => setOpen(true)}>Preencher detalhes da loja</button>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <FormField label="Preço promocional" optional error={fieldError(error, 'promo_price')}
            hint={salePrice ? `Preço de venda: ${formatBRL(salePrice)}${pct ? ` · desconto de ${pct}%` : ''}` : undefined}>
            <NumInput prefix="R$" value={s.promo_price} onChange={(v) => set('promo_price', v)} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Promoção de" error={fieldError(error, 'promo_starts_at')}>
              <Input type="date" value={s.promo_starts_at} onChange={(e) => set('promo_starts_at', e.target.value)} />
            </FormField>
            <FormField label="até" error={fieldError(error, 'promo_ends_at')}>
              <Input type="date" value={s.promo_ends_at} onChange={(e) => set('promo_ends_at', e.target.value)} />
            </FormField>
          </div>
          <FormField label="Material e acabamento" optional error={fieldError(error, 'material_finish')}>
            <Input value={s.material_finish} onChange={(e) => set('material_finish', e.target.value)} placeholder="Banhado a ouro 18k" />
          </FormField>
          <FormField label="Medidas" optional error={fieldError(error, 'dimensions')}>
            <Input value={s.dimensions} onChange={(e) => set('dimensions', e.target.value)} placeholder="Corrente 45 cm · pingente 1,5 cm" />
          </FormField>
          <FormField label="Peso" optional error={fieldError(error, 'weight_grams')}>
            <NumInput suffix="g" value={s.weight_grams} onChange={(v) => set('weight_grams', v)} />
          </FormField>
          <FormField label="Garantia" optional hint="Em branco, usa a garantia padrão da loja" error={fieldError(error, 'warranty')}>
            <Input value={s.warranty} onChange={(e) => set('warranty', e.target.value)} placeholder="1 ano contra defeitos no banho" />
          </FormField>
          <FormField label="Endereço na loja" optional hint="Gerado a partir do nome se ficar em branco" error={fieldError(error, 'slug')} className="sm:col-span-2">
            <div className="flex items-center gap-1 text-sm"><span className="shrink-0 text-muted">{store?.domain?.verified ? store.domain.host : `/loja/${store?.store_slug ?? "…"}`}/produto/</span>
              <Input value={s.slug} onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} placeholder="colar-coracao-dourado" />
            </div>
          </FormField>
          <FormField label="Título para o Google" optional error={fieldError(error, 'seo_title')}>
            <Input value={s.seo_title} maxLength={160} onChange={(e) => set('seo_title', e.target.value)} />
          </FormField>
          <FormField label="Descrição para o Google" optional error={fieldError(error, 'seo_description')}>
            <Input value={s.seo_description} maxLength={320} onChange={(e) => set('seo_description', e.target.value)} />
          </FormField>
          {product ? <Gallery product={product} /> : <p className="text-xs text-muted sm:col-span-2">Salve o produto para adicionar fotos extras à galeria.</p>}
        </div>
      )}
    </section>
  );
}
