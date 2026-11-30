import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '../Icon';
import { useQueryClient } from '@tanstack/react-query';
import { lookupOrder, retryPayment, useOrder, useStoreConfig, type PublicOrder, type StoreConfig } from '../api';
import { brl, maskCep, whatsappLink } from '../format';
import { useSeo } from '../seo';
import { trackPurchase } from '../analytics';
import { ApiError } from '../../lib/api';
import { CheckoutHeader } from './Checkout';
import { useCustomer } from '../account';

export const dateBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Bloco de pagamento: QR Code do Pix, boleto, cartão ou nova tentativa. */
export function PaymentBox({ o, token, onUpdate }: { o: PublicOrder; token: string; onUpdate: (o: PublicOrder) => void }) {
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const p = o.payment;
  if (!p) return null;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2500);
    } catch {
      /* navegador sem permissão: a cliente copia à mão */
    }
  };
  const retry = async () => {
    setBusy(true);
    setErr('');
    try {
      onUpdate(await retryPayment(o.number, token));
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.message : 'Não foi possível agora. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  if (p.approved) {
    return <div className="lj-pago"><Icon name="check-circle" /> <span><strong>Pagamento aprovado!</strong>Já estamos separando suas peças.</span></div>;
  }
  if (o.status !== 'aguardando_pagamento') return null;
  if (p.error || p.rejected) {
    return (
      <div className="lj-sucesso__pagar">
        <strong>{p.rejected ? 'O pagamento não foi aprovado.' : p.error}</strong>
        {p.rejected && <p>Você pode tentar de novo. Se preferir, fale com a gente pelo WhatsApp.</p>}
        <button type="button" className="lj-btn-vinho" onClick={retry} disabled={busy}>{busy ? 'Gerando…' : 'Tentar pagar novamente'}</button>
        {err && <p className="lj-erro">{err}</p>}
      </div>
    );
  }
  if (o.payment_method === 'pix' && p.pix_qr_code) {
    return (
      <div className="lj-pix">
        <strong>Pague com Pix para confirmar</strong>
        {p.pix_qr_code_base64 && <img src={`data:image/png;base64,${p.pix_qr_code_base64}`} alt="QR Code do Pix" width={220} height={220} />}
        <p>Abra o app do seu banco, escolha Pix e leia o QR Code, ou use o Pix Copia e Cola:</p>
        <div className="lj-pix__codigo"><code>{p.pix_qr_code}</code></div>
        <button type="button" className="lj-btn-ouro" onClick={() => copy(p.pix_qr_code!, 'pix')}><Icon name="file" /> {copied === 'pix' ? 'Código copiado!' : 'Copiar código Pix'}</button>
        {p.expires_at && <small>Válido até {dateBR(p.expires_at)}. Esta página atualiza sozinha quando o pagamento cair.</small>}
      </div>
    );
  }
  if (o.payment_method === 'boleto' && p.boleto_url) {
    return (
      <div className="lj-pix">
        <strong>Seu boleto está pronto</strong>
        <a href={p.boleto_url} target="_blank" rel="noopener noreferrer" className="lj-btn-vinho"><Icon name="barcode" /> Abrir boleto</a>
        {p.boleto_line && (<>
          <div className="lj-pix__codigo"><code>{p.boleto_line}</code></div>
          <button type="button" className="lj-btn-contorno" onClick={() => copy(p.boleto_line!, 'boleto')}>{copied === 'boleto' ? 'Linha copiada!' : 'Copiar linha digitável'}</button>
        </>)}
        <small>A compensação leva até 3 dias úteis. As peças ficam reservadas até lá.</small>
      </div>
    );
  }
  if (p.checkout_url) {
    return (
      <div className="lj-pix">
        <strong>Falta pagar com o cartão</strong>
        <a href={p.checkout_url} className="lj-btn-vinho"><Icon name="lock" /> Pagar com cartão no Mercado Pago</a>
        <small>Se você já pagou, aguarde alguns instantes: esta página atualiza sozinha.</small>
      </div>
    );
  }
  return null;
}

/** Depois da compra sem cadastro: criar senha e já ficar com o pedido na conta. */
function CreateAccountBox({ o, token }: { o: PublicOrder; token: string }) {
  const { customer, register } = useCustomer();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <div className="lj-pago"><Icon name="check-circle" /> <span><strong>Conta criada!</strong>Este pedido já está em <Link to="/loja/conta">Minha Conta</Link>.</span></div>;
  if (customer) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (pw.length < 8 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return setErr('Use pelo menos 8 caracteres, com letras e números.');
    if (pw !== pw2) return setErr('As senhas não conferem.');
    setBusy(true);
    try {
      await register({ name: o.customer.name, email: o.customer.email, password: pw, password_confirmation: pw2, order_number: o.number, order_token: token });
      setDone(true);
    } catch (ex) {
      if (ex instanceof ApiError && ex.first('email')) setExists(true);
      else setErr(ex instanceof ApiError ? ex.first('password') ?? ex.first('name') ?? ex.message : 'Não foi possível agora.');
    } finally {
      setBusy(false);
    }
  };
  if (exists) return <p className="lj-ck-conta">Você já tem conta com <strong>{o.customer.email}</strong>. <Link to="/loja/conta">Entre</Link> para ver seus pedidos.</p>;
  return (
    <form className="lj-criar-conta" onSubmit={submit} noValidate>
      <strong>Crie uma senha e acompanhe tudo em Minha Conta</strong>
      <small>Usamos o nome e o e-mail deste pedido ({o.customer.email}). Na próxima compra, seus dados já vêm preenchidos.</small>
      <div>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Crie uma senha" autoComplete="new-password" aria-label="Senha" />
        <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Repita a senha" autoComplete="new-password" aria-label="Confirme a senha" />
        <button className="lj-btn-contorno" disabled={busy || !pw}>{busy ? 'Criando…' : 'Criar conta'}</button>
      </div>
      {err && <p className="lj-erro">{err}</p>}
    </form>
  );
}

/** Tela final do checkout: pedido criado, pagamento e próximos passos. */
export function OrderSuccess() {
  const { numero = '' } = useParams();
  const [sp] = useSearchParams();
  const qc = useQueryClient();
  const token = sp.get('token') ?? (() => {
    try {
      return sessionStorage.getItem(`lj_pedido_${numero}`) ?? '';
    } catch {
      return '';
    }
  })();
  const { data: cfg } = useStoreConfig();
  const { data: o, isLoading, error } = useOrder(numero, token, { paymentId: sp.get('payment_id'), poll: true });
  useSeo(cfg ? `Pedido ${numero} | ${cfg.store_name}` : undefined);
  // Guarda o token nesta aba e tira do endereço, para ele não ficar no histórico nem ir para as métricas.
  useEffect(() => {
    if (!sp.get('token')) return;
    try {
      sessionStorage.setItem(`lj_pedido_${numero}`, sp.get('token')!);
      const u = new URL(window.location.href);
      u.searchParams.delete('token');
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    } catch {
      /* ignora */
    }
  }, [numero, sp]);
  // Compra medida uma vez, só para o pedido feito neste navegador.
  const [fromCheckout] = useState(() => {
    try {
      return !!sessionStorage.getItem(`lj_pedido_${numero}`);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!o || !fromCheckout || o.status === 'cancelado') return;
    trackPurchase({
      number: o.number, total: o.total, shipping: o.shipping_price, coupon: o.coupon_code,
      items: o.items.map((i) => ({ item_id: i.sku, item_name: i.name, price: Number(i.unit_price), quantity: i.quantity })),
    });
  }, [o?.number]); // eslint-disable-line react-hooks/exhaustive-deps
  const paid = !!o?.payment?.approved || ['pago', 'em_separacao', 'enviado', 'entregue'].includes(o?.status ?? '');
  const wa = o ? whatsappLink(cfg?.whatsapp, paid ? `Olá! Fiz o pedido ${o.number} e gostaria de falar sobre ele.` : `Olá! Acabei de fazer o pedido ${o.number} (${brl(o.total)}, ${o.payment_label}). Pode me ajudar com o pagamento?`) : null;

  return (
    <div className="lj lj-ck">
      <CheckoutHeader cfg={cfg} />
      <main className="lj-ck-corpo" id="conteudo">
        {isLoading && <p className="lj-ck-carregando">Carregando seu pedido…</p>}
        {(error || (!isLoading && !o)) && (
          <div className="lj-vazio lj-vazio--pagina">
            <h1>Pedido não encontrado</h1>
            <p>Confira o link ou acompanhe pelo número do pedido e o e-mail da compra.</p>
            <Link to="/loja/rastreio" className="lj-btn-vinho">Acompanhar pedido</Link>
          </div>
        )}
        {o && (
          <section className="lj-sucesso">
            <Icon name="check-circle" className="lj-sucesso__ico" />
            <h1>{paid ? 'Compra Realizada com Sucesso!' : 'Pedido Realizado!'}</h1>
            <p>{paid ? 'Seu pedido foi confirmado e já estamos preparando tudo com muito carinho.' : 'Seu pedido foi registrado e as peças já estão reservadas para você.'}</p>
            <div className="lj-sucesso__numero">
              <Icon name="file" />
              <span>Número do Pedido<strong>#{o.number}</strong></span>
            </div>
            <PaymentBox o={o} token={token} onUpdate={(n) => qc.setQueryData(['store', 'order', numero, token], n)} />
            {!o.payment && o.status === 'aguardando_pagamento' && (
              <div className="lj-sucesso__pagar">
                <strong>Total {brl(o.total)} · {o.payment_label}{o.payment_method === 'cartao' && o.installments > 1 ? ` em ${o.installments}x sem juros` : ''}</strong>
                {o.payment_instructions && <p>{o.payment_instructions}</p>}
                {o.expires_at && <small>A reserva das peças vale até {dateBR(o.expires_at)}.</small>}
              </div>
            )}
            {cfg?.emails && <p>Enviamos a confirmação para <strong>{o.customer.email}</strong>.</p>}
            <CreateAccountBox o={o} token={token} />
            <div className="lj-sucesso__acoes">
              {wa && !o.payment && <a href={wa} className="lj-btn-whats" target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" /> Combinar pagamento pelo WhatsApp</a>}
              <Link to={`/loja/rastreio?numero=${encodeURIComponent(o.number)}&email=${encodeURIComponent(o.customer.email)}`} className="lj-btn-vinho"><Icon name="box" /> Acompanhar Pedido</Link>
              <Link to="/loja" className="lj-btn-contorno"><Icon name="edit" /> Continuar Comprando</Link>
              {wa && o.payment && <a href={wa} className="lj-link lj-sucesso__ajuda" target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" /> Precisa de ajuda? Fale com a gente</a>}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export function OrderDetails({ o }: { o: PublicOrder }) {
  return (
    <div className="lj-rastreio__pedido">
      <div className="lj-rastreio__topo">
        <span>Pedido <strong>#{o.number}</strong><small>feito em {dateBR(o.created_at)}</small></span>
        <em className={`lj-status lj-status--${o.status}`}>{o.status_label}</em>
      </div>
      {o.tracking_code && <p className="lj-rastreio__codigo">Código de rastreio: <strong>{o.tracking_code}</strong> <a href={`https://rastreamento.correios.com.br/app/index.php?objeto=${encodeURIComponent(o.tracking_code)}`} target="_blank" rel="noopener noreferrer">Rastrear nos Correios</a></p>}
      {o.payment_instructions && <p className="lj-ck-dica">{o.payment_instructions}</p>}
      <ul className="lj-ck-resumo__itens">
        {o.items.map((i, n) => (
          <li key={n}>
            {i.image ? <img src={i.image} alt="" /> : <span className="lj-ck-resumo__sem" />}
            <span><strong>{i.name}</strong><small>Qtd: {i.quantity}</small></span>
            <b>{brl(i.total)}</b>
          </li>
        ))}
      </ul>
      <dl className="lj-ck-totais">
        <dt>Subtotal</dt><dd>{brl(o.subtotal)}</dd>
        {Number(o.discount) > 0 && (<><dt>Desconto ({o.coupon_code})</dt><dd className="lj-verde">– {brl(o.discount)}</dd></>)}
        {o.gift_wrap && (<><dt>Embalagem para presente</dt><dd>{brl(o.gift_wrap_price)}</dd></>)}
        <dt>Frete ({o.shipping_method})</dt><dd>{Number(o.shipping_price) > 0 ? brl(o.shipping_price) : 'Grátis'}</dd>
        {Number(o.payment_discount) > 0 && (<><dt>Desconto no Pix</dt><dd className="lj-verde">– {brl(o.payment_discount)}</dd></>)}
      </dl>
      <div className="lj-ck-total"><span>Total</span><strong>{brl(o.total)}</strong></div>
      <p className="lj-rastreio__end"><Icon name="pin" /> {o.address.street}, {o.address.number}{o.address.complement ? ` – ${o.address.complement}` : ''} · {o.address.district} – {o.address.city}/{o.address.state} · CEP {maskCep(o.address.cep)}</p>
    </div>
  );
}

/** Acompanhar pedido pelo número e e-mail (sem precisar de conta). */
export function Tracking() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const [sp] = useSearchParams();
  const [number, setNumber] = useState(sp.get('numero') ?? '');
  const [email, setEmail] = useState(sp.get('email') ?? '');
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useSeo(cfg ? `Acompanhar pedido | ${cfg.store_name}` : undefined);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr('');
    setBusy(true);
    try {
      setOrder(await lookupOrder(number, email));
    } catch (ex) {
      setOrder(null);
      setErr(ex instanceof ApiError ? ex.message : 'Não foi possível consultar agora.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (sp.get('numero') && sp.get('email')) void submit();
    // consulta automática só ao chegar pelo link da confirmação
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="lj-pagina lj-pagina--texto">
      <nav className="lj-trilha" aria-label="Você está em">
        <Link to="/loja"><Icon name="home" /> Início</Link>
        <Icon name="chevron-right" className="lj-trilha__sep" />
        <strong>Acompanhar Pedido</strong>
      </nav>
      <h1 className="lj-pagina__titulo">Acompanhar Pedido</h1>
      <form className="lj-rastreio" onSubmit={submit}>
        <label className="lj-campo"><span>Número do pedido</span><input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Ex.: LUXO-10001" required /></label>
        <label className="lj-campo"><span>E-mail da compra</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <button className="lj-btn-vinho" disabled={busy}>{busy ? 'Consultando…' : 'Consultar'}</button>
      </form>
      {err && <p className="lj-erro">{err}</p>}
      {order && <OrderDetails o={order} />}
    </div>
  );
}
