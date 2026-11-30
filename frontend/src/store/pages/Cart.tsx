import { Link, useOutletContext } from 'react-router-dom';
import Decimal from 'decimal.js';
import { Icon } from '../Icon';
import type { StoreConfig } from '../api';
import { useCart } from '../cart';
import { brl, productUrl } from '../format';
import { useSeo } from '../seo';
import { ShippingBox } from './ProductPage';

export default function Cart() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { items, count, subtotal, setQty, remove } = useCart();
  useSeo(cfg ? `Carrinho | ${cfg.store_name}` : undefined);
  const freeMin = cfg?.free_shipping_min ? new Decimal(cfg.free_shipping_min) : null;
  const missing = freeMin && freeMin.gt(0) ? Decimal.max(0, freeMin.minus(subtotal)) : null;
  const progress = freeMin && freeMin.gt(0) ? Math.min(100, subtotal.div(freeMin).times(100).toNumber()) : 0;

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
      <div className="lj-carrinho__corpo">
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
              </div>
              <div className="lj-qtd lj-item__qtd">
                <button type="button" aria-label="Diminuir" disabled={i.qty <= 1} onClick={() => setQty(i.id, i.qty - 1)}>
                  <Icon name="minus" />
                </button>
                <input type="number" min={1} max={i.max} value={i.qty} aria-label={`Quantidade de ${i.name}`} onChange={(e) => setQty(i.id, Number(e.target.value))} />
                <button type="button" aria-label="Aumentar" disabled={i.qty >= i.max} onClick={() => setQty(i.id, i.qty + 1)}>
                  <Icon name="plus" />
                </button>
              </div>
              <div className="lj-item__sub">
                <span>Subtotal</span>
                <strong>{brl(new Decimal(i.price).times(i.qty))}</strong>
              </div>
              <button type="button" className="lj-item__remover" aria-label={`Remover ${i.name}`} onClick={() => remove(i.id)}>
                <Icon name="trash" />
              </button>
            </article>
          ))}
        </section>

        <aside className="lj-resumo">
          <h2>Resumo do Pedido</h2>
          <dl>
            <dt>Subtotal ({count} {count === 1 ? 'item' : 'itens'})</dt>
            <dd>{brl(subtotal)}</dd>
            <dt>Frete</dt>
            <dd>Calcule abaixo</dd>
          </dl>
          <div className="lj-resumo__total">
            <span>Total</span>
            <strong>{brl(subtotal)}</strong>
          </div>
          {missing && (
            <div className="lj-gratis">
              <Icon name="truck" />
              <div>
                {missing.gt(0) ? (
                  <p>Falta <b>{brl(missing)}</b> para o <b>Frete Grátis</b></p>
                ) : (
                  <p><b>Você ganhou Frete Grátis!</b></p>
                )}
                <div className="lj-gratis__barra"><span style={{ width: `${progress}%` }} /></div>
              </div>
              <small>{brl(freeMin!)}</small>
            </div>
          )}
          <ShippingBox subtotal={subtotal.toFixed(2)} compact />
          <Link to="/loja/checkout" className="lj-btn-ouro lj-btn-grande">
            <Icon name="shield" /> Finalizar Compra
          </Link>
        </aside>
      </div>
    </div>
  );
}
