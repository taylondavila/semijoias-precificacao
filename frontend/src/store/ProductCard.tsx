import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import type { StoreProduct } from './api';
import { useCart } from './cart';
import { brl, productUrl } from './format';

export function FavButton({ id, className = '' }: { id: number; className?: string }) {
  const { isFavorite, toggleFavorite } = useCart();
  const on = isFavorite(id);
  return (
    <button
      type="button"
      className={`lj-fav ${on ? 'is-on' : ''} ${className}`}
      aria-pressed={on}
      aria-label={on ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(id);
      }}
    >
      <Icon name="heart" />
    </button>
  );
}

export function ProductImage({ p, className = '' }: { p: Pick<StoreProduct, 'image' | 'name'>; className?: string }) {
  return p.image ? (
    <img src={p.image} alt={p.name} loading="lazy" className={className} />
  ) : (
    <span className={`lj-semfoto ${className}`} aria-hidden="true">
      <Icon name="diamond" />
    </span>
  );
}

export function ProductCard({ p, layout = 'grade' }: { p: StoreProduct; layout?: 'grade' | 'lista' }) {
  const { add } = useCart();
  return (
    <article className={`lj-card ${layout === 'lista' ? 'lj-card--lista' : ''} ${p.available ? '' : 'is-indisp'}`}>
      <Link to={productUrl(p.slug)} className="lj-card__midia" aria-label={p.name}>
        <ProductImage p={p} className="lj-card__img" />
        {p.discount_pct ? <span className="lj-tag">-{p.discount_pct}%</span> : p.is_new ? <span className="lj-tag lj-tag--novo">Novo</span> : null}
        {!p.available && <span className="lj-card__esgotado">Esgotado</span>}
      </Link>
      <FavButton id={p.id} className="lj-card__fav" />
      <div className="lj-card__corpo">
        <h3 className="lj-card__nome">
          <Link to={productUrl(p.slug)}>{p.name}</Link>
        </h3>
        <div className="lj-card__precos">
          {p.original_price ? <s className="lj-card__de">{brl(p.original_price)}</s> : <span className="lj-card__de lj-card__de--vazio" />}
          <span className="lj-card__preco">{brl(p.price)}</span>
          {p.installments.count > 1 ? (
            <span className="lj-card__parc">
              Em até {p.installments.count}x de {brl(p.installments.value)}
            </span>
          ) : (
            <span className="lj-card__parc">à vista</span>
          )}
        </div>
        <button type="button" className="lj-btn-comprar" disabled={!p.available} onClick={() => add(p)}>
          <Icon name="cart" className="lj-btn-comprar__ico" />
          {p.available ? (p.preorder ? 'Encomendar' : 'Comprar') : 'Indisponível'}
        </button>
      </div>
    </article>
  );
}

export function CardSkeleton() {
  return (
    <div className="lj-card lj-card--esqueleto" aria-hidden="true">
      <div className="lj-card__midia" />
      <div className="lj-card__corpo">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

export function SectionTitle({ children, link }: { children: string; link?: { to: string; label: string } }) {
  return (
    <div className="lj-titulo">
      <span className="lj-titulo__linha" />
      <Icon name="diamond" className="lj-titulo__ico" />
      <h2>{children}</h2>
      <span className="lj-titulo__linha" />
      {link && (
        <Link to={link.to} className="lj-titulo__link">
          {link.label} <Icon name="arrow-right" />
        </Link>
      )}
    </div>
  );
}
