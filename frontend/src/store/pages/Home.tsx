import { Link, useOutletContext } from 'react-router-dom';
import { Icon } from '../Icon';
import { useStoreHome, type StoreConfig, type StoreProduct } from '../api';
import { CardSkeleton, ProductCard, SectionTitle } from '../ProductCard';
import { brl } from '../format';
import { useSeo } from '../seo';
import heroBg from '../assets/hero-bg.jpg';
import { BannerCarousel } from '../BannerCarousel';
import { routerLink } from '../base';

function Section({ title, items, link, loading }: { title: string; items?: StoreProduct[]; link: string; loading: boolean }) {
  if (!loading && !items?.length) return null;
  return (
    <section className="lj-secao">
      <SectionTitle link={{ to: link, label: 'Ver todos' }}>{title}</SectionTitle>
      <div className="lj-grade">
        {loading ? Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />) : items!.slice(0, 6).map((p) => <ProductCard key={p.id} p={p} />)}
      </div>
    </section>
  );
}

export default function Home() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { data, isLoading } = useStoreHome();
  useSeo(cfg ? cfg.seo?.title || `${cfg.store_name} | Semi joias` : undefined, cfg?.seo?.description || cfg?.hero.subtitle);
  const hero = cfg?.hero;
  const isExternal = hero?.button_link.startsWith('http');
  const freeMin = cfg?.free_shipping_min && Number(cfg.free_shipping_min) > 0 ? brl(cfg.free_shipping_min) : null;

  const banners = data?.banners ?? [];

  return (
    <>
      {banners.length > 0 ? (
        <BannerCarousel banners={banners} />
      ) : isLoading ? (
        <div className="lj-hero" aria-hidden="true" />
      ) : (
      <section className="lj-hero" style={{ backgroundImage: `url(${heroBg})` }} aria-label="Destaque">
        <div className="lj-hero__texto">
          <h1 className="lj-hero__titulo">
            {hero?.title ?? 'Semi Joias que Valorizam o seu'} <em>{hero?.highlight ?? 'Brilho'}</em>
          </h1>
          <p className="lj-hero__sub">{hero?.subtitle}</p>
          {hero &&
            (isExternal ? (
              <a href={hero.button_link} className="lj-btn-ouro lj-hero__btn">
                {hero.button_label} <Icon name="arrow-right" />
              </a>
            ) : (
              <Link to={routerLink(hero.button_link)} className="lj-btn-ouro lj-hero__btn">
                {hero.button_label} <Icon name="arrow-right" />
              </Link>
            ))}
        </div>
        <ul className="lj-hero__selos">
          <li><Icon name="diamond" /><span>Qualidade<br />Premium</span></li>
          <li><Icon name="shield" /><span>Garantia<br />das Peças</span></li>
          <li><Icon name="sparkle" /><span>Hipoalergênicas<br /><small>(Não causam alergia)</small></span></li>
        </ul>
      </section>
      )}

      <div className="lj-vitrine">
        <ul className="lj-beneficios">
          <li><Icon name="truck-big" /><span><strong>Frete Grátis</strong>{freeMin ? `Acima de ${freeMin}` : 'Consulte condições'}</span></li>
          <li><Icon name="card" /><span><strong>Parcelamento</strong>Até {cfg?.max_installments ?? 6}x sem juros</span></li>
          <li><Icon name="shield" /><span><strong>Compra Segura</strong>Seus dados protegidos</span></li>
          <li><Icon name="headset" /><span><strong>Atendimento</strong>Suporte via WhatsApp</span></li>
        </ul>

        <Section title="Destaques da Loja" items={data?.featured} link="/produtos" loading={isLoading} />
        <Section title="Mais Vendidos" items={data?.best_sellers} link="/produtos?ordem=mais_vendidos" loading={false} />
        <Section title="Promoções" items={data?.promotions} link="/produtos?promocao=1" loading={false} />
        <Section title="Novidades" items={data?.new_arrivals} link="/produtos?ordem=novidades" loading={false} />
      </div>
    </>
  );
}
