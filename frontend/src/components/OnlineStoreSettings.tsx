import { useEffect, useState } from 'react';
import type { SettingsTab } from './settingsTabs';
import { tabWithError } from './settingsTabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { storeLink, type StoreSettingsAdmin } from '../lib/types';
import { StoreDomainCard } from './StoreDomainCard';
import { Card, ErrorBox, Field, Input, NumInput, Spinner, Toggle, fieldError } from './ui';
import { DraftNotice } from './DraftNotice';
import { loadDraft, useAutosave } from '../lib/draft';

/** Em qual aba fica cada campo da loja virtual (para levar até o erro ao salvar). */
const fieldTab = (field: string): SettingsTab =>
  field === 'store_enabled' || /^config\.(promo_messages|whatsapp|contact_email|instagram)/.test(field) ? 'loja'
    : /^config\.(hero|seo_|google_|ga4_|meta_pixel)/.test(field) ? 'marketing'
    : /^config\.(order_notify_email|emails_enabled)/.test(field) ? 'integracoes'
    : 'vendas';

/**
 * Configurações da loja virtual. É um formulário só (um botão de salvar), dividido em abas:
 * "loja" (vitrine e atendimento), "vendas" (pagamento e entrega), "marketing" (banner, SEO, métricas)
 * e "integracoes" (Mercado Pago e e-mails).
 * Todas ficam montadas; só a aba ativa aparece, assim nada se perde ao trocar de aba.
 */
export default function OnlineStoreSettings({ tab, onTab }: { tab: SettingsTab; onTab: (t: SettingsTab) => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['store-settings'], queryFn: () => api.get<StoreSettingsAdmin>('/settings/store') });
  const [f, setF] = useState<StoreSettingsAdmin | null>(null);
  const [saved, setSaved] = useState(false);
  // Salvamento automático: as alterações ficam guardadas no navegador até clicar em salvar.
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const autosave = useAutosave('loja-virtual', f, data ?? null);
  useEffect(() => {
    if (!data || f) return;
    const d = loadDraft<Partial<StoreSettingsAdmin>>('loja-virtual');
    setF(d ? { ...data, store_enabled: d.data.store_enabled ?? data.store_enabled, config: { ...data.config, ...(d.data.config ?? {}) } } : data);
    setRestoredAt(d?.savedAt ?? null);
  }, [data, f]);
  const discardDraft = () => { autosave.clear(); setRestoredAt(null); if (data) setF(data); };
  const save = useMutation({
    mutationFn: () => api.put<StoreSettingsAdmin>('/settings/store', f),
    onSuccess: (s) => { autosave.clear(); setRestoredAt(null); qc.setQueryData(['store-settings'], s); setF(s); setSaved(true); setTimeout(() => setSaved(false), 2000); },
    onError: (e) => { const t = tabWithError(e, fieldTab); if (t && t !== tab) onTab(t); },
  });
  const testMail = useMutation({ mutationFn: () => api.post<{ message: string }>('/settings/store/test-email') });
  const mine = tab === 'loja' || tab === 'vendas' || tab === 'marketing' || tab === 'integracoes';
  if (!f) return mine ? <Spinner /> : null;
  const c = f.config;
  const err = save.error;
  const setC = (patch: Partial<typeof c>) => setF({ ...f, config: { ...c, ...patch } });
  const setHero = (k: keyof typeof c.hero, v: string) => setC({ hero: { ...c.hero, [k]: v } });
  const msgs = [0, 1, 2, 3].map((i) => c.promo_messages[i] ?? '');
  const ship = c.shipping_options;
  const setShip = (i: number, patch: Partial<(typeof ship)[number]>) => setC({ shipping_options: ship.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const show = (t: SettingsTab) => (tab === t ? '' : 'hidden');

  return (
    <form className={`space-y-4 ${mine ? '' : 'hidden'}`} onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DraftNotice restoredAt={restoredAt} savedAt={null} onDiscard={discardDraft} />

      {/* ───── Aba Loja virtual ───── */}
      <Card title="Loja no ar" description="Liga ou desliga a sua vitrine pública. Cada conta tem a própria loja, com endereço próprio." className={show('loja')}
        actions={data?.store_url && <a href={storeLink(data)} target="_blank" rel="noreferrer" className="btn-ghost shrink-0 text-sm"><ExternalLink size={15} /> Abrir loja</a>}>
        <Toggle checked={f.store_enabled} onChange={(v) => setF({ ...f, store_enabled: v })} label={<span className="font-medium">Loja virtual ativa</span>} />
        <p className="mt-1 pl-6 text-xs text-muted">Só aparecem os produtos marcados como “Publicar na loja” e com preço calculado. Custo e margem nunca são exibidos.</p>
        <Field label="Endereço da sua loja" className="mt-4" hint="Só letras minúsculas, números e hífen. Ao trocar, o endereço antigo deixa de funcionar." error={fieldError(err, 'store_slug')}>
          <div className="flex items-center gap-1 text-sm">
            <span className="shrink-0 text-muted">{window.location.origin}/loja/</span>
            <Input value={f.store_slug ?? ''} maxLength={60} onChange={(e) => setF({ ...f, store_slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
          </div>
        </Field>
      </Card>
      {data && <StoreDomainCard data={data} className={show('loja')} />}

      {/* ───── Aba Integrações ───── */}
      {data?.payments && (
        <Card title="Mercado Pago" description="Recebimento online por Pix, cartão e boleto." className={show('integracoes')}>
          <div className={`rounded-lg border p-3 text-sm ${data.payments.mercadopago ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
            <div className="font-medium">{data.payments.mercadopago ? 'Mercado Pago conectado: Pix, cartão e boleto online' : 'Pagamento online ainda não conectado'}</div>
            {data.payments.mercadopago ? (
              <p className="mt-1 text-xs text-muted">
                Pagamentos aprovados marcam o pedido como pago e baixam o estoque sozinhos.
                {!data.payments.webhook_signature && ' Para mais segurança, cadastre também a assinatura secreta do webhook (MERCADOPAGO_WEBHOOK_SECRET).'}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted">Sem as chaves, os pedidos ficam aguardando e você combina o pagamento pelo WhatsApp. As chaves são colocadas nas variáveis de ambiente do servidor, nunca aqui.</p>
            )}
            <p className="mt-1 break-all text-xs text-muted">Endereço do webhook: <code>{data.payments.webhook_url}</code></p>
          </div>
        </Card>
      )}
      <Card title="E-mails" description="Avisos automáticos de pedido para as clientes e para você." className={show('integracoes')}>
        <div className={`rounded-lg border p-3 text-sm ${data?.emails?.configured ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium">{data?.emails?.configured ? `E-mails da loja ativos (enviados por ${data.emails.from})` : 'Envio de e-mails ainda não configurado'}</div>
            {data?.emails?.configured && (
              <button type="button" className="btn-ghost text-xs" disabled={testMail.isPending} onClick={() => testMail.mutate()}>
                {testMail.isPending ? 'Enviando…' : 'Enviar e-mail de teste'}
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            {data?.emails?.configured
              ? 'As clientes recebem a confirmação do pedido, o aviso de pagamento aprovado, o código de rastreio e o link de nova senha.'
              : 'Configure o SMTP nas variáveis de ambiente do servidor (MAIL_...). Até lá, a loja funciona normalmente, só não envia e-mails.'}
          </p>
          {testMail.data && <p className="mt-1 text-xs text-green-800">{testMail.data.message}</p>}
          {testMail.error && <p className="mt-1 text-xs text-red-700">{testMail.error.message}</p>}
        </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Toggle checked={c.emails_enabled !== false} onChange={(v) => setC({ emails_enabled: v })} label="Enviar e-mails de pedido para as clientes" />
            <Field label="Receber aviso de novo pedido em" hint="Vazio: vai para o e-mail do seu login" error={fieldError(err, 'config.order_notify_email')}>
              <Input type="email" value={c.order_notify_email ?? ''} placeholder="pedidos@sualoja.com.br" onChange={(e) => setC({ order_notify_email: e.target.value || null })} />
            </Field>
          </div>
      </Card>

      <Card title="Faixa de avisos do topo" description="Frases curtas que passam no alto da loja (ex.: frete grátis, desconto no Pix)." className={show('loja')}>
          <div className="grid gap-3 sm:grid-cols-2">
            {msgs.map((m, i) => (
              <Field key={i} label={`Aviso ${i + 1}`} error={fieldError(err, `config.promo_messages.${i}`)}>
                <Input value={m} maxLength={80} onChange={(e) => { const n = [...msgs]; n[i] = e.target.value; setC({ promo_messages: n }); }} />
              </Field>
            ))}
          </div>
      </Card>

      <Card title="Banner padrão" description="Aparece no topo da loja quando não há nenhum banner com imagem no ar (veja Banners da página inicial, abaixo)." className={show('marketing')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Título" error={fieldError(err, 'config.hero.title')}><Input value={c.hero.title ?? ''} maxLength={80} onChange={(e) => setHero('title', e.target.value)} /></Field>
            <Field label="Destaque do título (em dourado)" error={fieldError(err, 'config.hero.highlight')}><Input value={c.hero.highlight ?? ''} maxLength={40} onChange={(e) => setHero('highlight', e.target.value)} /></Field>
            <Field label="Texto de apoio" className="sm:col-span-2" error={fieldError(err, 'config.hero.subtitle')}><Input value={c.hero.subtitle ?? ''} maxLength={160} onChange={(e) => setHero('subtitle', e.target.value)} /></Field>
            <Field label="Texto do botão" error={fieldError(err, 'config.hero.button_label')}><Input value={c.hero.button_label ?? ''} maxLength={30} onChange={(e) => setHero('button_label', e.target.value)} /></Field>
            <Field label="Link do botão" hint="Ex.: /loja/categoria/colares (página da sua loja)" error={fieldError(err, 'config.hero.button_link')}><Input value={c.hero.button_link ?? ''} onChange={(e) => setHero('button_link', e.target.value)} /></Field>
          </div>
      </Card>

      <Card title="Atendimento e redes" description="Como as clientes falam com você." className={show('loja')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="WhatsApp (com DDD)" hint="Mostra o botão flutuante. Em branco, esconde." error={fieldError(err, 'config.whatsapp')}>
              <Input value={c.whatsapp ?? ''} inputMode="tel" placeholder="31 99999-8888" onChange={(e) => setC({ whatsapp: e.target.value })} />
            </Field>
            <Field label="Mensagem inicial do WhatsApp" error={fieldError(err, 'config.whatsapp_message')}><Input value={c.whatsapp_message ?? ''} onChange={(e) => setC({ whatsapp_message: e.target.value })} /></Field>
            <Field label="E-mail de contato" error={fieldError(err, 'config.contact_email')}><Input type="email" value={c.contact_email ?? ''} onChange={(e) => setC({ contact_email: e.target.value })} /></Field>
            <Field label="Instagram" error={fieldError(err, 'config.instagram')}><Input value={c.instagram ?? ''} placeholder="@sualoja" onChange={(e) => setC({ instagram: e.target.value })} /></Field>
          </div>
      </Card>

      {/* ───── Aba Vendas e entrega ───── */}
      <Card title="Pagamento" description="Formas aceitas, parcelamento e o que acontece com pedidos não pagos." className={show('vendas')}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Parcelas sem juros (máx.)" error={fieldError(err, 'config.max_installments')}>
              <NumInput suffix="x" value={String(c.max_installments ?? '')} onChange={(v) => setC({ max_installments: Number(v) || 1 })} />
            </Field>
            <Field label="Parcela mínima" error={fieldError(err, 'config.min_installment')}>
              <NumInput prefix="R$" value={c.min_installment ?? ''} onChange={(v) => setC({ min_installment: v || null })} />
            </Field>
            <Field label="Desconto no Pix" error={fieldError(err, 'config.pix_discount_pct')}>
              <NumInput suffix="%" value={c.pix_discount_pct ?? ''} onChange={(v) => setC({ pix_discount_pct: v || '0' })} />
            </Field>
            <div className="sm:col-span-3">
              <span className="label">Formas de pagamento aceitas</span>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                {([['pix', 'Pix'], ['cartao', 'Cartão de crédito'], ['boleto', 'Boleto']] as const).map(([k, l]) => (
                  <Toggle key={k} checked={c.payment_methods.includes(k)} label={l}
                    onChange={(v) => setC({ payment_methods: v ? [...c.payment_methods, k] : c.payment_methods.filter((m) => m !== k) })} />
                ))}
              </div>
              {fieldError(err, 'config.payment_methods') && <p className="mt-1 text-xs text-red-700">Escolha pelo menos uma forma de pagamento.</p>}
            </div>
            <Field label="Reserva do pedido sem pagamento" hint="Depois disso o pedido expira e as peças voltam a ficar disponíveis" error={fieldError(err, 'config.order_expiry_hours')}>
              <NumInput suffix="horas" value={String(c.order_expiry_hours ?? '')} onChange={(v) => setC({ order_expiry_hours: Number(v) || null })} />
            </Field>
            <Field label="Prefixo do número do pedido" hint="Ex.: LUXO gera LUXO-10001" error={fieldError(err, 'config.order_prefix')}>
              <Input value={c.order_prefix ?? ''} maxLength={10} onChange={(e) => setC({ order_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
            </Field>
            <Field label="Mensagem após o pedido" className="sm:col-span-3" hint="Aparece na confirmação enquanto o pagamento online não está conectado" error={fieldError(err, 'config.payment_instructions')}>
              <Input value={c.payment_instructions ?? ''} maxLength={300} onChange={(e) => setC({ payment_instructions: e.target.value })} />
            </Field>
          </div>
      </Card>

      <Card title="Entrega" description="Frete, prazos, garantia e embalagem para presente." className={show('vendas')}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Frete grátis a partir de" error={fieldError(err, 'config.free_shipping_min')} hint="Em branco, sem frete grátis">
              <NumInput prefix="R$" value={c.free_shipping_min ?? ''} onChange={(v) => setC({ free_shipping_min: v || null })} />
            </Field>
            <Field label="Prazo de envio" error={fieldError(err, 'config.dispatch_time')}><Input value={c.dispatch_time ?? ''} onChange={(e) => setC({ dispatch_time: e.target.value })} /></Field>
            <Field label="Prazo de entrega (texto)" error={fieldError(err, 'config.delivery_estimate')}><Input value={c.delivery_estimate ?? ''} onChange={(e) => setC({ delivery_estimate: e.target.value })} /></Field>
            <Field label="Garantia padrão" error={fieldError(err, 'config.warranty')}><Input value={c.warranty ?? ''} onChange={(e) => setC({ warranty: e.target.value })} /></Field>
            <Field label="Embalagem para presente" hint="Em branco, não oferece" error={fieldError(err, 'config.gift_wrap_price')}>
              <NumInput prefix="R$" value={c.gift_wrap_price ?? ''} onChange={(v) => setC({ gift_wrap_price: v || null })} />
            </Field>
          </div>
          <div className="mt-4">
            <span className="label">Opções de frete</span>
            <p className="mb-2 text-xs text-muted">Valores fixos por enquanto. O cálculo pelos Correios ou transportadora entra quando a conta for conectada.</p>
            <div className="space-y-2">
              {ship.map((o, i) => (
                <div key={i} className="grid grid-cols-[1fr_120px_1fr_auto] items-start gap-2">
                  <Input aria-label="Nome" value={o.name} placeholder="PAC" onChange={(e) => setShip(i, { name: e.target.value })} />
                  <NumInput aria-label="Valor" prefix="R$" value={o.price} onChange={(v) => setShip(i, { price: v })} />
                  <Input aria-label="Prazo" value={o.days ?? ''} placeholder="5 a 8 dias úteis" onChange={(e) => setShip(i, { days: e.target.value })} />
                  <button type="button" className="btn-danger p-2" aria-label="Remover opção" onClick={() => setC({ shipping_options: ship.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            {ship.length < 6 && (
              <button type="button" className="btn-outline mt-2" onClick={() => setC({ shipping_options: [...ship, { name: '', price: '0', days: '' }] })}><Plus size={16} /> Opção de frete</button>
            )}
          </div>
      </Card>

      <Card title="Google e redes sociais" description="Como a loja aparece no Google e na prévia do link no WhatsApp e no Instagram. Em branco, usa o nome da loja e o texto do banner." className={show('marketing')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Título da loja no Google" hint={`${(c.seo_title ?? '').length}/70 · Ex.: Nome da loja | Semi joias banhadas a ouro`} error={fieldError(err, 'config.seo_title')}>
              <Input value={c.seo_title ?? ''} maxLength={70} onChange={(e) => setC({ seo_title: e.target.value || null })} />
            </Field>
            <Field label="Código de verificação do Google Search Console" hint='Só o código que vem em content="…"' error={fieldError(err, 'config.google_site_verification')}>
              <Input value={c.google_site_verification ?? ''} maxLength={100} onChange={(e) => setC({ google_site_verification: e.target.value.trim() || null })} />
            </Field>
            <Field label="Descrição da loja" className="sm:col-span-2" hint={`${(c.seo_description ?? '').length}/300 · Ideal entre 120 e 160 caracteres`} error={fieldError(err, 'config.seo_description')}>
              <Input value={c.seo_description ?? ''} maxLength={300} onChange={(e) => setC({ seo_description: e.target.value || null })} />
            </Field>
          </div>
          <p className="mt-2 break-all text-xs text-muted">Mapa do site para enviar ao Search Console: <code>{window.location.origin}/sitemap.xml</code></p>
      </Card>

      <Card title="Métricas de visitas e vendas" description="Só carregam depois que a visitante aceita os cookies no aviso da loja (LGPD). Registram visitas, produtos vistos, carrinho, início do checkout e compras." className={show('marketing')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Google Analytics 4 (ID de métricas)" hint="Formato G-XXXXXXXXXX" error={fieldError(err, 'config.ga4_id')}>
              <Input value={c.ga4_id ?? ''} placeholder="G-XXXXXXXXXX" onChange={(e) => setC({ ga4_id: e.target.value.trim().toUpperCase() || null })} />
            </Field>
            <Field label="Meta Pixel (Facebook e Instagram)" hint="Só os números do ID do Pixel" error={fieldError(err, 'config.meta_pixel_id')}>
              <Input value={c.meta_pixel_id ?? ''} inputMode="numeric" placeholder="1234567890123456" onChange={(e) => setC({ meta_pixel_id: e.target.value.trim() || null })} />
            </Field>
          </div>
      </Card>

      <div className="card z-10 flex lg:sticky lg:bottom-3 flex-wrap items-center justify-between gap-3 p-3 sm:px-5">
        <p className="text-xs text-muted">Salva tudo da loja virtual: abas Loja virtual, Vendas e entrega, Marketing e Integrações.</p>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <DraftNotice restoredAt={null} savedAt={autosave.savedAt} onDiscard={discardDraft} />
          <button className="btn-primary" disabled={save.isPending}>{saved ? <><Check size={16} /> Salvo</> : 'Salvar loja virtual'}</button>
        </div>
        {err && <div className="w-full"><ErrorBox error={err} /></div>}
      </div>
    </form>
  );
}
