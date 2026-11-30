import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '../Icon';
import { lookupOrder, useOrder, useStoreConfig, type PublicOrder, type StoreConfig } from '../api';
import { brl, maskCep, whatsappLink } from '../format';
import { useSeo } from '../seo';
import { ApiError } from '../../lib/api';
import { CheckoutHeader } from './Checkout';

const dateBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Tela final do checkout: pedido criado, aguardando pagamento. */
export function OrderSuccess() {
  const { numero = '' } = useParams();
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? (() => {
    try {
      return sessionStorage.getItem(`lj_pedido_${numero}`) ?? '';
    } catch {
      return '';
    }
  })();
  const { data: cfg } = useStoreConfig();
  const { data: o, isLoading, error } = useOrder(numero, token);
  useSeo(cfg ? `Pedido ${numero} | ${cfg.store_name}` : undefined);
  const wa = o ? whatsappLink(cfg?.whatsapp, `Olá! Acabei de fazer o pedido ${o.number} (${brl(o.total)}, ${o.payment_label}). Como faço o pagamento?`) : null;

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
            <h1>Pedido Realizado com Sucesso!</h1>
            <p>Seu pedido foi registrado e as peças já estão reservadas para você.</p>
            <div className="lj-sucesso__numero">
              <Icon name="file" />
              <span>Número do Pedido<strong>#{o.number}</strong></span>
            </div>
            <div className="lj-sucesso__pagar">
              <strong>Total {brl(o.total)} · {o.payment_label}{o.payment_method === 'cartao' && o.installments > 1 ? ` em ${o.installments}x sem juros` : ''}</strong>
              {o.payment_instructions && <p>{o.payment_instructions}</p>}
              {o.expires_at && <small>A reserva das peças vale até {dateBR(o.expires_at)}.</small>}
            </div>
            <p>Você receberá a confirmação no e-mail <strong>{o.customer.email}</strong>.</p>
            <div className="lj-sucesso__acoes">
              {wa && <a href={wa} className="lj-btn-whats" target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" /> Combinar pagamento pelo WhatsApp</a>}
              <Link to={`/loja/rastreio?numero=${encodeURIComponent(o.number)}&email=${encodeURIComponent(o.customer.email)}`} className="lj-btn-vinho"><Icon name="box" /> Acompanhar Pedido</Link>
              <Link to="/loja" className="lj-btn-contorno"><Icon name="edit" /> Continuar Comprando</Link>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function OrderDetails({ o }: { o: PublicOrder }) {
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
