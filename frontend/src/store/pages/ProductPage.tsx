import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Icon } from '../Icon';
import { quoteShipping, useStoreProduct, type ShippingQuote, type StoreConfig, type StoreProduct } from '../api';
import { useCart } from '../cart';
import { FavButton, ProductImage } from '../ProductCard';
import { brl, categoryUrl, maskCep, onlyDigits, productUrl } from '../format';
import { useSeo } from '../seo';
import { trackViewItem } from '../analytics';
import presente from '../assets/presente.jpg';
import { ApiError } from '../../lib/api';

function Gallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    setI(0);
  }, [images]);
  if (!images.length) {
    return (
      <div className="lj-galeria lj-galeria--vazia">
        <ProductImage p={{ image: null, name }} className="lj-galeria__principal" />
      </div>
    );
  }
  const go = (d: number) => setI((n) => (n + d + images.length) % images.length);
  return (
    <div className="lj-galeria">
      {images.length > 1 && (
        <ul className="lj-galeria__miniaturas">
          {images.map((img, n) => (
            <li key={img.url}>
              <button type="button" className={n === i ? 'is-on' : ''} onClick={() => setI(n)} aria-label={`Foto ${n + 1}`}>
                <img src={img.url} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lj-galeria__principal">
        <img src={images[i].url} alt={images[i].alt} />
        {images.length > 1 && (
          <>
            <button type="button" className="lj-galeria__seta lj-galeria__seta--esq" aria-label="Foto anterior" onClick={() => go(-1)}>
              <Icon name="chevron-left" />
            </button>
            <button type="button" className="lj-galeria__seta lj-galeria__seta--dir" aria-label="Próxima foto" onClick={() => go(1)}>
              <Icon name="chevron-right" />
            </button>
          </>
        )}
        <button type="button" className="lj-galeria__zoom" aria-label="Ampliar foto" onClick={() => setZoom(true)}>
          <Icon name="expand" />
        </button>
      </div>
      {zoom && (
        <div className="lj-zoom" role="dialog" aria-modal="true" aria-label="Foto ampliada" onClick={() => setZoom(false)}>
          <img src={images[i].url} alt={images[i].alt} />
          <button type="button" className="lj-zoom__fechar" aria-label="Fechar">
            <Icon name="x" />
          </button>
        </div>
      )}
    </div>
  );
}

function Qty({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="lj-qtd">
      <button type="button" aria-label="Diminuir" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <Icon name="minus" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={value}
        aria-label="Quantidade"
        onChange={(e) => onChange(Math.max(1, Math.min(max, Number(e.target.value) || 1)))}
      />
      <button type="button" aria-label="Aumentar" disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

export function ShippingBox({ subtotal, compact = false }: { subtotal: string; compact?: boolean }) {
  const [cep, setCep] = useState(() => {
    try {
      return localStorage.getItem('lj_cep') ?? '';
    } catch {
      return '';
    }
  });
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (onlyDigits(cep).length !== 8) {
      setErr('Digite um CEP com 8 números.');
      return;
    }
    setLoading(true);
    try {
      setQuote(await quoteShipping(cep, subtotal));
      try {
        localStorage.setItem('lj_cep', cep);
      } catch {
        /* ignora */
      }
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.message : 'Não foi possível calcular agora.');
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className={`lj-frete ${compact ? 'lj-frete--compacto' : ''}`}>
      <h3>
        <Icon name="truck" /> Calcular frete e prazo
      </h3>
      <form onSubmit={submit} className="lj-frete__form">
        <input value={cep} onChange={(e) => setCep(maskCep(e.target.value))} placeholder="Digite seu CEP" inputMode="numeric" aria-label="CEP" />
        <button type="submit" className="lj-btn-vinho" disabled={loading}>
          {loading ? '...' : 'Calcular'}
        </button>
      </form>
      {err && <p className="lj-erro">{err}</p>}
      {quote && (
        <ul className="lj-frete__opcoes">
          {quote.options.map((o) => (
            <li key={o.id}>
              <span>
                <strong>{o.name}</strong>
                {o.days && <small>{o.days}</small>}
              </span>
              <b className={o.free ? 'is-gratis' : ''}>{o.free ? 'Grátis' : brl(o.price)}</b>
            </li>
          ))}
        </ul>
      )}
      <a className="lj-frete__nao-sei" href="https://buscacepinter.correios.com.br/app/endereco/index.php" target="_blank" rel="noopener noreferrer">
        Não sei meu CEP
      </a>
    </div>
  );
}

function RelatedCard({ p }: { p: StoreProduct }) {
  const { add } = useCart();
  return (
    <article className="lj-rel">
      <Link to={productUrl(p.slug)} className="lj-rel__midia">
        <ProductImage p={p} />
      </Link>
      <div className="lj-rel__corpo">
        <Link to={productUrl(p.slug)} className="lj-rel__nome">{p.name}</Link>
        {p.original_price && (
          <span className="lj-rel__de">
            <s>{brl(p.original_price)}</s>
            <span className="lj-pilula">-{p.discount_pct}%</span>
          </span>
        )}
        <strong className="lj-rel__preco">{brl(p.price)}</strong>
      </div>
      <FavButton id={p.id} className="lj-rel__fav" />
      <button type="button" className="lj-rel__cart" aria-label={`Adicionar ${p.name} ao carrinho`} disabled={!p.available} onClick={() => add(p)}>
        <Icon name="cart" />
      </button>
    </article>
  );
}

export default function ProductPage() {
  const { slug = '' } = useParams();
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { data: p, isLoading, error } = useStoreProduct(slug);
  const { add } = useCart();
  const nav = useNavigate();
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<'descricao' | 'material' | 'medidas'>('descricao');
  const [shared, setShared] = useState(false);
  useEffect(() => {
    setQty(1);
  }, [slug]);

  const jsonLd = useMemo(
    () =>
      p && {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.name,
        sku: p.sku,
        image: p.images.map((i) => i.url),
        description: p.seo_description,
        category: p.category?.name,
        brand: { '@type': 'Brand', name: cfg?.store_name },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'BRL',
          price: p.price,
          availability: p.available ? (p.preorder ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock') : 'https://schema.org/OutOfStock',
          url: window.location.href,
        },
      },
    [p, cfg?.store_name],
  );
  useEffect(() => {
    if (p) trackViewItem({ item_id: p.sku, item_name: p.name, price: Number(p.price), quantity: 1, item_category: p.category?.name });
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useSeo(p ? `${p.seo_title} | ${cfg?.store_name ?? 'Loja'}` : undefined, p?.seo_description, p?.image, jsonLd);

  if (isLoading) return <div className="lj-produto lj-produto--carregando" aria-busy="true" />;
  if (error || !p) {
    return (
      <div className="lj-vazio lj-vazio--pagina">
        <h1>Produto não encontrado</h1>
        <p>Ele pode ter sido removido ou o link está incorreto.</p>
        <Link to="/loja/produtos" className="lj-btn-vinho">Ver todos os produtos</Link>
      </div>
    );
  }

  const bullets = (p.description ?? '')
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
  const intro = bullets.length > 1 ? null : p.description;
  const share = async () => {
    const data = { title: p.name, text: `${p.name} por ${brl(p.price)}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(window.location.href);
        setShared(true);
        setTimeout(() => setShared(false), 2500);
      }
    } catch {
      /* compartilhamento cancelado */
    }
  };
  const buyNow = () => {
    add(p, qty);
    nav('/loja/carrinho');
  };

  return (
    <div className="lj-produto">
      <nav className="lj-trilha" aria-label="Você está em">
        <Link to="/loja"><Icon name="home" /> Início</Link>
        <Icon name="chevron-right" className="lj-trilha__sep" />
        {p.category && (
          <>
            <Link to={categoryUrl(p.category.slug)}>{p.category.name}</Link>
            <Icon name="chevron-right" className="lj-trilha__sep" />
          </>
        )}
        <strong>{p.name}</strong>
      </nav>

      <div className="lj-produto__topo">
        <Gallery images={p.images} name={p.name} />

        <section className="lj-produto__info">
          {(p.featured || p.is_new) && (
            <span className="lj-selo">
              <Icon name="sparkle" /> {p.featured ? 'Mais Vendido' : 'Novidade'}
            </span>
          )}
          <h1 className="lj-produto__nome">{p.name}</h1>
          <p className="lj-produto__meta">
            SKU: {p.sku}
            {p.category && (
              <>
                <span className="lj-produto__sep">|</span>Categoria: <Link to={categoryUrl(p.category.slug)}>{p.category.name}</Link>
              </>
            )}
          </p>
          {p.original_price && (
            <p className="lj-produto__de">
              <s>{brl(p.original_price)}</s>
              <span className="lj-pilula">-{p.discount_pct}%</span>
            </p>
          )}
          <p className="lj-produto__preco">{brl(p.price)}</p>
          {p.installments.count > 1 && (
            <div className="lj-produto__parc">
              <Icon name="card" />
              <span>
                Em até <b>{p.installments.count}x</b> de <b>{brl(p.installments.value)}</b> sem juros
                <br />
                no cartão de crédito
              </span>
            </div>
          )}
          {intro && <p className="lj-produto__resumo">{intro}</p>}
          <ul className="lj-atributos">
            <li><Icon name="diamond" /><span>Acabamento<br />Premium</span></li>
            <li><Icon name="drop" /><span>Banho de<br />Alta Qualidade</span></li>
            <li><Icon name="leaf" /><span>Hipoalergênico<br />(Livre de Níquel)</span></li>
            <li><Icon name="shield" /><span>Garantia<br />das peças</span></li>
          </ul>
        </section>

        <aside className="lj-compra" aria-label="Comprar">
          <div className="lj-compra__box">
            <div className={`lj-estoque ${p.available ? (p.preorder ? 'is-encomenda' : '') : 'is-esgotado'}`}>
              <span>
                <Icon name={p.available ? 'check' : 'x'} />
                {p.available ? (p.preorder ? 'Disponível sob encomenda' : p.low_stock ? 'Últimas unidades' : 'Disponível em estoque') : 'Produto esgotado'}
              </span>
              {p.available && !p.preorder && <small>{cfg?.dispatch_time}</small>}
            </div>
            {p.available && (
              <div className="lj-compra__qtd">
                <span>Quantidade:</span>
                <Qty value={qty} max={p.max_quantity} onChange={setQty} />
              </div>
            )}
            <button type="button" className="lj-btn-vinho lj-btn-grande" disabled={!p.available} onClick={() => add(p, qty)}>
              <Icon name="cart" /> Adicionar ao carrinho
            </button>
            <button type="button" className="lj-btn-ouro lj-btn-grande" disabled={!p.available} onClick={buyNow}>
              <Icon name="bolt" /> Comprar agora
            </button>
            <div className="lj-compra__extras">
              <FavButton id={p.id} className="lj-compra__fav" />
              <button type="button" onClick={share} className="lj-compra__share">
                <Icon name="share" /> {shared ? 'Link copiado!' : 'Compartilhar'}
              </button>
            </div>
            <ShippingBox subtotal={(Number(p.price) * qty).toFixed(2)} />
          </div>
          <ul className="lj-vantagens">
            <li><Icon name="truck-big" /><span><b>Frete grátis</b>{cfg?.free_shipping_min ? `acima de ${brl(cfg.free_shipping_min)}` : 'consulte'}</span></li>
            <li><Icon name="card" /><span><b>Parcele em até</b>{cfg?.max_installments ?? 6}x sem juros</span></li>
            <li><Icon name="gift" /><span><b>Embalagem</b>para presente</span></li>
          </ul>
        </aside>
      </div>

      <div className="lj-produto__baixo">
        <section className="lj-abas">
          <div className="lj-abas__lista" role="tablist">
            {(
              [
                ['descricao', 'Descrição'],
                ['material', 'Material e Cuidados'],
                ['medidas', 'Medidas'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
                {l}
              </button>
            ))}
          </div>
          <div className="lj-abas__painel" role="tabpanel">
            {tab === 'descricao' && (
              <div className="lj-detalhes">
                <div>
                  <h2>Detalhes do Produto</h2>
                  {bullets.length > 1 ? (
                    <ul className="lj-lista-check">
                      {bullets.map((b) => (
                        <li key={b}><Icon name="check" /> {b}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>{p.description || 'Peça selecionada com acabamento de alta qualidade.'}</p>
                  )}
                </div>
                <dl className="lj-ficha">
                  {p.material_finish && (<><dt><Icon name="layers" /> Material:</dt><dd>{p.material_finish}</dd></>)}
                  {p.dimensions && (<><dt><Icon name="ruler" /> Medidas:</dt><dd>{p.dimensions}</dd></>)}
                  {p.weight_grams && (<><dt><Icon name="weight" /> Peso:</dt><dd>Aprox. {Number(p.weight_grams).toLocaleString('pt-BR')} g</dd></>)}
                  <dt><Icon name="shield" /> Garantia:</dt>
                  <dd>{p.warranty}</dd>
                </dl>
              </div>
            )}
            {tab === 'material' && (
              <div className="lj-texto">
                <p><b>Material e acabamento:</b> {p.material_finish || 'Consulte nosso atendimento para detalhes do banho.'}</p>
                <p><b>Cuidados:</b> evite contato com perfumes, cremes, água do mar e piscina. Guarde a peça separada, em local seco, e limpe com flanela macia após o uso.</p>
                <p><b>Garantia:</b> {p.warranty}</p>
              </div>
            )}
            {tab === 'medidas' && (
              <div className="lj-texto">
                <p><b>Medidas:</b> {p.dimensions || 'Não informadas.'}</p>
                {p.weight_grams && <p><b>Peso:</b> aprox. {Number(p.weight_grams).toLocaleString('pt-BR')} g</p>}
                <p><b>Prazo de entrega:</b> {p.delivery_estimate}</p>
              </div>
            )}
          </div>
        </section>
        <figure className="lj-presente">
          <img src={presente} alt="Caixa de presente da loja com laço dourado" loading="lazy" />
        </figure>
      </div>

      {p.related.length > 0 && (
        <section className="lj-relacionados">
          <div className="lj-relacionados__cab">
            <h2>Produtos Relacionados</h2>
            <span className="lj-relacionados__linha" />
            <Link to={p.category ? categoryUrl(p.category.slug) : '/loja/produtos'} className="lj-titulo__link">
              Ver todos <Icon name="arrow-right" />
            </Link>
          </div>
          <div className="lj-relacionados__lista">
            {p.related.slice(0, 4).map((r) => (
              <RelatedCard key={r.id} p={r} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
