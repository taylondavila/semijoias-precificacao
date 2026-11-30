import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import type { StoreBanner } from './api';
import { routerLink } from './base';

const INTERVAL = 6000;

function BannerLink({ to, className, children, label }: { to: string | null; className: string; children: ReactNode; label?: string }) {
  if (!to) return <div className={className}>{children}</div>;
  if (/^https?:\/\//.test(to)) return <a href={to} className={className} aria-label={label} rel="noopener">{children}</a>;
  return <Link to={routerLink(to)} className={className} aria-label={label}>{children}</Link>;
}

/** Carrossel de banners da página inicial: troca sozinho, setas, bolinhas e arrastar no celular. */
export function BannerCarousel({ banners }: { banners: StoreBanner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef<number | null>(null);
  const n = banners.length;
  const go = useCallback((k: number) => setI(((k % n) + n) % n), [n]);

  useEffect(() => {
    if (n < 2 || paused || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => go(i + 1), INTERVAL);
    return () => window.clearTimeout(t);
  }, [i, n, paused, go]);
  useEffect(() => {
    if (i >= n) setI(0);
  }, [i, n]);

  return (
    <section
      className="lj-banners"
      aria-roledescription="carrossel"
      aria-label="Destaques"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        setPaused(false);
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
      }}
    >
      {banners.map((b, k) => {
        const text = !!(b.title || b.subtitle);
        const label = b.title ? [b.title, b.highlight].filter(Boolean).join(' ') : `Banner ${k + 1}`;
        const cta = text && b.link && b.button_label;
        return (
          <div
            key={b.id}
            className={`lj-banner${k === i ? ' is-ativo' : ''}${text ? ' lj-banner--texto' : ''}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${k + 1} de ${n}`}
            aria-hidden={k !== i}
          >
            <BannerLink to={cta ? null : b.link} className="lj-banner__img" label={cta ? undefined : label}>
              <picture>
                {b.mobile_image && <source media="(max-width: 640px)" srcSet={b.mobile_image} />}
                <img src={b.image} alt={text ? '' : label} loading={k === 0 ? 'eager' : 'lazy'} fetchPriority={k === 0 ? 'high' : 'auto'} />
              </picture>
            </BannerLink>
            {text && (
              <div className="lj-hero__texto lj-banner__texto">
                {k === 0 ? (
                  <h1 className="lj-hero__titulo">{b.title} {b.highlight && <em>{b.highlight}</em>}</h1>
                ) : (
                  <h2 className="lj-hero__titulo">{b.title} {b.highlight && <em>{b.highlight}</em>}</h2>
                )}
                {b.subtitle && <p className="lj-hero__sub">{b.subtitle}</p>}
                {cta && (
                  <BannerLink to={b.link} className="lj-btn-ouro lj-hero__btn">
                    {b.button_label} <Icon name="arrow-right" />
                  </BannerLink>
                )}
              </div>
            )}
          </div>
        );
      })}
      {n > 1 && (
        <>
          <button type="button" className="lj-banners__seta lj-banners__seta--ant" aria-label="Banner anterior" onClick={() => go(i - 1)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="lj-banners__seta lj-banners__seta--prox" aria-label="Próximo banner" onClick={() => go(i + 1)}>
            <Icon name="chevron-right" />
          </button>
          <div className="lj-banners__pontos">
            {banners.map((b, k) => (
              <button key={b.id} type="button" aria-label={`Ir para o banner ${k + 1}`} aria-current={k === i} className={k === i ? 'is-ativo' : ''} onClick={() => go(k)} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
