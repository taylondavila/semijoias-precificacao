import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStoreConfig, type StoreConfig } from './api';

/**
 * Métricas da loja (Google Analytics 4 e Meta Pixel). Nada é carregado antes de a
 * visitante aceitar os cookies (LGPD). Nunca enviamos nome, e-mail, CPF ou endereço.
 */
const CONSENT_KEY = 'lj_consent_v1';
const PURCHASE_KEY = 'lj_compras_medidas';

type Consent = 'granted' | 'denied' | null;
type Ids = { ga4: string | null; meta_pixel: string | null };
export interface TrackItem { item_id: string; item_name: string; price: number; quantity: number; item_category?: string }

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
    _fbq?: unknown;
  }
}

let ids: Ids = { ga4: null, meta_pixel: null };
let loaded = false;
const listeners = new Set<() => void>();

export function getConsent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(v: 'granted' | 'denied' | null) {
  try {
    if (v) localStorage.setItem(CONSENT_KEY, v);
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    /* navegação privada: vale só nesta visita */
  }
  if (v === 'granted') load();
  if (v === 'denied' && loaded) {
    window.gtag?.('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied' });
    window.fbq?.('consent', 'revoke');
  }
  listeners.forEach((l) => l());
}

const enabled = () => loaded && getConsent() === 'granted';
const hasIds = () => !!(ids.ga4 || ids.meta_pixel);

function addScript(src: string) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function load() {
  if (loaded || !hasIds()) return;
  loaded = true;
  if (ids.ga4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('config', ids.ga4, { send_page_view: false, anonymize_ip: true });
    addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga4)}`);
  }
  if (ids.meta_pixel) {
    if (!window.fbq) {
      const f = function (...args: unknown[]) {
        // Mesmo comportamento do snippet oficial: guarda as chamadas até o script carregar.
        (f as unknown as { callMethod?: (...a: unknown[]) => void }).callMethod
          ? (f as unknown as { callMethod: (...a: unknown[]) => void }).callMethod(...args)
          : f.queue!.push(args);
      } as NonNullable<Window['fbq']>;
      f.push = f;
      f.loaded = true;
      f.version = '2.0';
      f.queue = [];
      window.fbq = f;
      window._fbq = f;
      addScript('https://connect.facebook.net/en_US/fbevents.js');
    }
    window.fbq('init', ids.meta_pixel);
  }
  // Conta a página em que ela aceitou.
  pageView();
}

/** Chamado quando a configuração da loja chega. */
export function configureAnalytics(cfg: StoreConfig | undefined) {
  const next: Ids = { ga4: cfg?.analytics?.ga4 ?? null, meta_pixel: cfg?.analytics?.meta_pixel ?? null };
  if (next.ga4 === ids.ga4 && next.meta_pixel === ids.meta_pixel) return;
  ids = next;
  if (getConsent() === 'granted') load();
  listeners.forEach((l) => l());
}

/**
 * Endereço sem dados pessoais: links de pedido e de nova senha trazem um token de acesso,
 * que nunca vai para as métricas (o Pixel lê o endereço sozinho, então nessas telas ele fica de fora).
 */
const sensitive = () => /[?&](token|payment_id|preference_id|external_reference)=/.test(window.location.search);
const safeLocation = () => {
  const keep = new URLSearchParams(window.location.search);
  ['token', 'payment_id', 'preference_id', 'external_reference', 'collection_id', 'merchant_order_id'].forEach((k) => keep.delete(k));
  const q = keep.toString();
  return window.location.origin + window.location.pathname + (q ? `?${q}` : '');
};

let lastPage = '';
export function pageView() {
  if (!enabled()) return;
  const page = window.location.pathname + window.location.search;
  if (page === lastPage) return;
  lastPage = page;
  if (ids.ga4) window.gtag?.('event', 'page_view', { page_location: safeLocation(), page_title: document.title });
  if (ids.meta_pixel && !sensitive()) window.fbq?.('track', 'PageView');
}

const value = (items: TrackItem[]) => Math.round(items.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100;

function send(ga: string, meta: string, items: TrackItem[], extra: Record<string, unknown> = {}) {
  if (!enabled() || !items.length) return;
  const v = (extra.value as number | undefined) ?? value(items);
  if (ids.ga4) window.gtag?.('event', ga, { currency: 'BRL', value: v, items, page_location: safeLocation(), ...extra });
  if (ids.meta_pixel && !sensitive()) {
    window.fbq?.('track', meta, {
      currency: 'BRL', value: v, content_type: 'product', content_ids: items.map((i) => i.item_id),
      contents: items.map((i) => ({ id: i.item_id, quantity: i.quantity })), num_items: items.reduce((s, i) => s + i.quantity, 0),
    });
  }
}

export const trackViewItem = (item: TrackItem) => send('view_item', 'ViewContent', [item]);
export const trackAddToCart = (item: TrackItem) => send('add_to_cart', 'AddToCart', [item]);
export const trackBeginCheckout = (items: TrackItem[]) => send('begin_checkout', 'InitiateCheckout', items);

/** Compra: conta uma única vez por pedido neste navegador. */
export function trackPurchase(order: { number: string; total: string; shipping: string; items: TrackItem[]; coupon?: string | null }) {
  if (!enabled()) return;
  let done: string[] = [];
  try {
    done = JSON.parse(localStorage.getItem(PURCHASE_KEY) ?? '[]');
  } catch {
    done = [];
  }
  if (done.includes(order.number)) return;
  send('purchase', 'Purchase', order.items, {
    transaction_id: order.number, value: Number(order.total), shipping: Number(order.shipping), ...(order.coupon ? { coupon: order.coupon } : {}),
  });
  try {
    localStorage.setItem(PURCHASE_KEY, JSON.stringify([...done, order.number].slice(-30)));
  } catch {
    /* ignora */
  }
}

/** Liga as métricas à loja: lê os IDs, conta as páginas e mostra o aviso de cookies. */
export function StoreAnalytics() {
  const { data: cfg } = useStoreConfig();
  const loc = useLocation();
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => configureAnalytics(cfg), [cfg]);
  useEffect(() => {
    // Espera o título da página ser atualizado.
    const t = window.setTimeout(pageView, 300);
    return () => window.clearTimeout(t);
  }, [loc.pathname, loc.search]);

  if (!hasIds() || getConsent() !== null) return null;
  return (
    <div className="lj-cookies" role="region" aria-label="Aviso de cookies">
      <p>
        Usamos cookies para entender como a loja é usada e melhorar sua experiência. Você escolhe se aceita.{' '}
        <Link to="/loja/privacidade">Política de Privacidade</Link>
      </p>
      <div className="lj-cookies__botoes">
        <button type="button" className="lj-cookies__recusar" onClick={() => setConsent('denied')}>Recusar</button>
        <button type="button" className="lj-btn-ouro lj-cookies__aceitar" onClick={() => setConsent('granted')}>Aceitar</button>
      </div>
    </div>
  );
}

/** Botão na Política de Privacidade para mudar a escolha. */
export function CookieChoice() {
  const [c, setC] = useState(getConsent);
  return (
    <p>
      Sua escolha atual: <strong>{c === 'granted' ? 'cookies de métricas aceitos' : c === 'denied' ? 'cookies de métricas recusados' : 'ainda não escolhida'}</strong>.{' '}
      <button type="button" className="lj-link" onClick={() => { const v = c === 'granted' ? 'denied' : 'granted'; setConsent(v); setC(v); }}>
        {c === 'granted' ? 'Recusar cookies de métricas' : 'Aceitar cookies de métricas'}
      </button>
    </p>
  );
}
