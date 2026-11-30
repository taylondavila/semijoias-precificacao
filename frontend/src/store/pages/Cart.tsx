import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import Decimal from 'decimal.js';
import { Icon } from '../Icon';
import type { CartQuote, StoreConfig } from '../api';
import { useCart, useCartQuote } from '../cart';
import { brl, maskCep, onlyDigits, productUrl } from '../format';
import { useSeo } from '../seo';
import presente from '../assets/presente.jpg';

export function FreeShippingBar({ q }: { q: CartQuote }) {
  const min = q.shipping.free_shipping_min;
  if (!min) return null;
  const missing = q.shipping.remaining_for_free ? new Decimal(q.shipping.remaining_for_free) : new Decimal(0);
  const progress = Math.min(100, new Decimal(q.subtotal).div(min).times(100).toNumber());
  return (
    <div className="lj-gratis">
      <Icon name="truck" />
      <div>
        {missing.gt(0) ? <p>Falta <b>{brl(missing)}</b> para o <b>Frete Grátis</b></p> : <p><b>Você ganhou Frete Grátis!</b></p>}
        <div className="lj-gratis__barra"><span style={{ width: `${progress}%` }} /></div>
      </div>
      <small>{brl(min)}</small>
    </div>
  );
}

export function CouponBox({ q }: { q?: CartQuote }) {
  const { prefs, setPrefs } = useCart();
  const [code, setCode] = useState('');
  const [open, setOpen] = useState(false);
  const c = q?.coupon;
  if (c?.valid) {
    return (
      <>
        <dt className="lj-cupom__rotulo">
          Cupom de desconto
          <span className="lj-cupom__chip">
            {c.code}
            <button type="button" aria-label="Remover cupom" onClick={() => setPrefs({ coupon: null })}><Icon name="x" /></button>
          </span>
        </dt>
        <dd className="lj-verde">– {brl(c.discount)}</dd>
      </>
    );
  }
  const apply = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) setPrefs({ coupon: code.trim().toUpperCase() });
  };
  return (
    <div className="lj-cupom">
      {!open && !prefs.coupon ? (
        <button type="button" className="lj-link" onClick={() => setOpen(true)}><Icon name="percent" /> Tenho um cupom de desconto</button>
      ) : (
        <form onSubmit={apply} className="lj-cupom__form">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Código do cupom" aria-label="Código do cupom" maxLength={40} />
          <button type="submit" className="lj-btn-contorno">Aplicar</button>
        </form>
      )}
      {c && !c.valid && (
        <p className="lj-erro">
          {c.message}{' '}
          <button type="button" className="lj-link" onClick={() => { setPrefs({ coupon: null }); setCode(''); }}>Remover</button>
        </p>
      )}
    </div>
  );
}

/** CEP + escolha da modalidade de entrega (usado no carrinho). */
export function CepBox({ q }: { q?: CartQuote }) {
  const { prefs, setPrefs } = useCart();
  const [cep, setCep] = useState(maskCep(prefs.cep ?? ''));
  const [err, setErr] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (onlyDigits(cep).length !== 8) {
      setErr('Digite um CEP com 8 números.');
      return;
    }
    setErr('');
    setPrefs({ cep: onlyDigits(cep), shipping_id: prefs.shipping_id ?? 'opcao-1' });
  };
  const opts = q?.shipping.options ?? [];
  return (
    <div className="lj-frete lj-frete--compacto">
      <h3><Icon name="pin" /> Calcular Frete</h3>
      <form onSubmit={submit} className="lj-frete__form">
        <input value={cep} onChange={(e) => setCep(maskCep(e.target.value))} placeholder="Digite seu CEP" inputMode="numeric" aria-label="CEP" autoComplete="postal-code" />
        <button type="submit" className="lj-btn-vinho">Calcular</button>
      </form>
      {err && <p className="lj-erro">{err}</p>}
      {opts.length > 0 && (
        <ul className="lj-frete__opcoes" role="radiogroup" aria-label="Opções de entrega">
          {opts.map((o) => (
            <li key={o.id}>
              <label className="lj-frete__radio">
                <input type="radio" name="frete" checked={prefs.shipping_id === o.id} onChange={() => setPrefs({ shipping_id: o.id })} />
                <span><strong>{o.name}</strong>{o.days && <small>{o.days}</small>}</span>
              </label>
              <b className={o.free ? 'is-gratis' : ''}>{o.free ? 'Grátis' : brl(o.price)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Issues({ q }: { q?: CartQuote }) {
  if (!q?.issues.length) return null;
  return (
    <div className="lj-aviso" role="status">
      <Icon name="sparkle" />
      <ul>{q.issues.map((i, n) => <li key={n}>{i.message}</li>)}</ul>
    </div>
  );
}

export default function Cart() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const nav = useNavigate();
  const { items, count, subtotal, setQty, remove, prefs, setPrefs } = useCart();
  const { data: q, isFetching } = useCartQuote();
  useSeo(cfg ? `Carrinho | ${cfg.store_name}` : undefined);

  if (!items.length) {
    return (
      <div className="lj-vazio lj-vazio--pagina">
        <Icon name="cart" className="lj-vazio__ico" />
        <h1>Seu carrinho está vazio</h1>
        <p>Que tal conhecer nossas peças mais vendidas?</p>
        <Link to="/loja/produtos" className="lj-btn-vinho">Ver produtos</Link>
      </div>
    );
  }

  const giftPrice = q?.gift_wrap.price ?? cfg?.gift_wrap_price ?? null;
  const ship = q?.shipping.selected;

  return (
    <div className="lj-carrinho">
      <div className="lj-carrinho__cab">
        <h1>
          <Icon name="cart" /> Carrinho de Compras <small>({count} {count === 1 ? 'item' : 'itens'})</small>
        </h1>
        <Link to="/loja/produtos" className="lj-btn-contorno">
          <Icon name="arrow-right" className="lj-inverte" /> Continuar comprando
        </Link>
      </div>
      <Issues q={q} />
      <div className="lj-carrinho__corpo">
        <div className="lj-carrinho__esq">
          <section className="lj-carrinho__itens" aria-label="Itens do carrinho">
            {items.map((i) => (
              <article key={i.id} className="lj-item">
                <Link to={productUrl(i.slug)} className="lj-item__img">
                  {i.image ? <img src={i.image} alt={i.name} /> : <Icon name="diamond" />}
                </Link>
                <div className="lj-item__info">
                  <Link to={productUrl(i.slug)} className="lj-item__nome">{i.name}</Link>
                  <small>SKU: {i.sku}</small>
                  {i.original_price && <s>{brl(i.original_price)}</s>}
                  <strong>{brl(i.price)}</strong>
                  {q?.items.find((l) => l.id === i.id)?.preorder && <em className="lj-item__encomenda">Sob encomenda</em>}
                </div>
                <div className="lj-qtd lj-item__qtd">
                  <button type="button" aria-label="Diminuir" disabled={i.qty <= 1} onClick={() => setQty(i.id, i.qty - 1)}><Icon name="minus" /></button>
                  <input type="number" min={1} max={i.max} value={i.qty} aria-label={`Quantidade de ${i.name}`} onChange={(e) => setQty(i.id, Number(e.target.value))} />
                  <button type="button" aria-label="Aumentar" disabled={i.qty >= i.max} onClick={() => setQty(i.id, i.qty + 1)}><Icon name="plus" /></button>
                </div>
                <div className="lj-item__sub">
                  <span>Subtotal</span>
                  <strong>{brl(new Decimal(i.price).times(i.qty))}</strong>
                </div>
                <button type="button" className="lj-item__remover" aria-label={`Remover ${i.name}`} onClick={() => remove(i.id)}><Icon name="trash" /></button>
              </article>
            ))}
          </section>
          {giftPrice && (
            <label className="lj-presente">
              <img src={presente} alt="" />
              <Icon name="gift" className="lj-presente__ico" />
              <span className="lj-presente__txt"><strong>Embalagem para Presente</strong>Deixe seu pedido ainda mais especial!</span>
              <input type="checkbox" checked={prefs.gift_wrap} onChange={(e) => setPrefs({ gift_wrap: e.target.checked })} />
              <b>{brl(giftPrice)}</b>
            </label>
          )}
        </div>

        <aside className="lj-resumo" aria-busy={isFetching}>
          <h2>Resumo do Pedido</h2>
          <dl>
            <dt>Subtotal ({count} {count === 1 ? 'item' : 'itens'})</dt>
            <dd>{brl(q?.subtotal ?? subtotal)}</dd>
            {q?.coupon?.valid && <CouponBox q={q} />}
            {q?.gift_wrap.selected && (<><dt>Embalagem para presente</dt><dd>{brl(q.gift_wrap.price)}</dd></>)}
            <dt>Frete</dt>
            <dd>{ship ? (ship.free ? <span className="lj-verde">Grátis</span> : brl(ship.price)) : 'Calcule abaixo'}</dd>
          </dl>
          {!q?.coupon?.valid && <CouponBox q={q} />}
          <div className="lj-resumo__total">
            <span>Total</span>
            <strong>{brl(q?.total ?? subtotal)}</strong>
          </div>
          {q && <FreeShippingBar q={q} />}
          <CepBox q={q} />
          <button type="button" className="lj-btn-ouro lj-btn-grande" disabled={!q || !q.items.length} onClick={() => nav('/loja/checkout')}>
            <Icon name="lock" /> Finalizar Compra
          </button>
        </aside>
      </div>
    </div>
  );
}
