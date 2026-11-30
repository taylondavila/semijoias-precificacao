import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '../Icon';
import { useCatalog, type CatalogFilters, type StoreConfig } from '../api';
import { CardSkeleton, ProductCard } from '../ProductCard';
import { brl } from '../format';
import { useSeo } from '../seo';
import banner from '../assets/catalogo-banner.jpg';

const PRICE_MAX = 500;
const SORTS = [
  ['relevancia', 'Mais relevantes'],
  ['mais_vendidos', 'Mais Vendidos'],
  ['menor_preco', 'Menor preço'],
  ['maior_preco', 'Maior preço'],
  ['novidades', 'Novidades'],
] as const;
const DISCOUNTS = [
  ['', 'Todos'],
  ['10', '10% ou mais'],
  ['20', '20% ou mais'],
  ['30', '30% ou mais'],
] as const;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="lj-filtro">
      <button type="button" className="lj-filtro__cab" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {title}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} />
      </button>
      {open && <div className="lj-filtro__corpo">{children}</div>}
    </div>
  );
}

function PriceRange({ min, max, onChange }: { min: number; max: number; onChange: (min: number, max: number) => void }) {
  const [lo, setLo] = useState(min);
  const [hi, setHi] = useState(max);
  useEffect(() => {
    setLo(min);
    setHi(max);
  }, [min, max]);
  useEffect(() => {
    if (lo === min && hi === max) return;
    const t = setTimeout(() => onChange(lo, hi), 450);
    return () => clearTimeout(t);
  }, [lo, hi]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (v: number) => (v / PRICE_MAX) * 100;
  return (
    <div className="lj-faixa">
      <div className="lj-faixa__valores">
        <span>{brl(lo)}</span>
        <span>{hi >= PRICE_MAX ? `${brl(PRICE_MAX)}+` : brl(hi)}</span>
      </div>
      <div className="lj-faixa__trilho">
        <span className="lj-faixa__ativo" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" min={0} max={PRICE_MAX} step={5} value={lo} aria-label="Preço mínimo"
          onChange={(e) => setLo(Math.min(Number(e.target.value), hi - 5))} />
        <input type="range" min={0} max={PRICE_MAX} step={5} value={hi} aria-label="Preço máximo"
          onChange={(e) => setHi(Math.max(Number(e.target.value), lo + 5))} />
      </div>
    </div>
  );
}

export default function Catalog() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const [layout, setLayout] = useState<'grade' | 'lista'>(() => (localStorage.getItem('lj_layout') === 'lista' ? 'lista' : 'grade'));
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filters: CatalogFilters = useMemo(() => {
    const f: CatalogFilters = {};
    params.forEach((v, k) => ((f as Record<string, string>)[k] = v));
    if (slug && !f.categoria) f.categoria = slug;
    return f;
  }, [params, slug]);
  const selectedCats = (filters.categoria ?? '').split(',').filter(Boolean);
  const { data, isLoading, isFetching, error } = useCatalog(filters);

  const categoryName = data?.category?.name;
  const title = filters.q ? `Resultados para “${filters.q}”` : filters.promocao ? 'Promoções' : (categoryName ?? 'Nossos Produtos');
  useSeo(cfg ? `${title} | ${cfg.store_name}` : undefined, `Compre ${categoryName ?? 'semi joias'} com parcelamento sem juros e garantia.`);

  /** Atualiza a URL; a categoria vira parâmetro quando há mais de uma ou nenhuma. */
  const update = (patch: Partial<CatalogFilters>) => {
    const next: Record<string, string> = {};
    Object.entries({ ...filters, ...patch, page: patch.page ?? undefined }).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) next[k] = String(v);
    });
    const cats = (next.categoria ?? '').split(',').filter(Boolean);
    if (cats.length === 1 && !next.q && !next.promocao) {
      delete next.categoria;
      const s = new URLSearchParams(next).toString();
      nav(`/loja/categoria/${cats[0]}${s ? `?${s}` : ''}`);
    } else if (slug) {
      const s = new URLSearchParams(next).toString();
      nav(`/loja/produtos${s ? `?${s}` : ''}`);
    } else {
      setParams(next);
    }
  };

  const toggleCat = (s: string) => {
    const set = new Set(selectedCats);
    if (set.has(s)) set.delete(s);
    else set.add(s);
    update({ categoria: [...set].join(',') || undefined });
  };
  const setLayoutPersist = (l: 'grade' | 'lista') => {
    setLayout(l);
    try {
      localStorage.setItem('lj_layout', l);
    } catch {
      /* ignora */
    }
  };

  const from = data ? (data.current_page - 1) * data.per_page + 1 : 0;
  const to = data ? Math.min(data.total, data.current_page * data.per_page) : 0;
  const priceMin = Number(filters.preco_min ?? 0);
  const priceMax = filters.preco_max ? Number(filters.preco_max) : PRICE_MAX;
  const activeCount =
    selectedCats.length + (filters.preco_min || filters.preco_max ? 1 : 0) + (filters.desconto_min ? 1 : 0) + (filters.disponivel ? 1 : 0) + (filters.promocao ? 1 : 0);

  const sidebar = (
    <aside className={`lj-filtros ${filtersOpen ? 'is-aberto' : ''}`} aria-label="Filtros">
      <div className="lj-filtros__cab">
        <Icon name="sliders" />
        <h2>Filtrar Produtos</h2>
        <button type="button" className="lj-filtros__fechar" aria-label="Fechar filtros" onClick={() => setFiltersOpen(false)}>
          <Icon name="x" />
        </button>
      </div>
      <Group title="Categoria">
        <label className="lj-check">
          <input type="checkbox" checked={selectedCats.length === 0} onChange={() => update({ categoria: undefined })} />
          <span>Todos os Produtos <em>({data?.facets.total ?? 0})</em></span>
        </label>
        {(data?.facets.categories ?? []).map((c) => (
          <label key={c.slug} className="lj-check">
            <input type="checkbox" checked={selectedCats.includes(c.slug)} onChange={() => toggleCat(c.slug)} />
            <span>{c.name} <em>({c.count})</em></span>
          </label>
        ))}
      </Group>
      <Group title="Faixa de Preço">
        <PriceRange
          min={priceMin}
          max={priceMax}
          onChange={(lo, hi) => update({ preco_min: lo > 0 ? String(lo) : undefined, preco_max: hi < PRICE_MAX ? String(hi) : undefined })}
        />
      </Group>
      <Group title="Desconto">
        {DISCOUNTS.map(([v, label]) => (
          <label key={v} className="lj-check">
            <input type="checkbox" checked={(filters.desconto_min ?? '') === v} onChange={() => update({ desconto_min: v || undefined })} />
            <span>{label}</span>
          </label>
        ))}
      </Group>
      <Group title="Disponibilidade">
        <label className="lj-check">
          <input type="checkbox" checked={!!filters.disponivel} onChange={() => update({ disponivel: filters.disponivel ? undefined : '1' })} />
          <span>Somente em estoque</span>
        </label>
        <label className="lj-check">
          <input type="checkbox" checked={!!filters.promocao} onChange={() => update({ promocao: filters.promocao ? undefined : '1' })} />
          <span>Em promoção</span>
        </label>
      </Group>
      {activeCount > 0 && (
        <button type="button" className="lj-filtros__limpar" onClick={() => nav('/loja/produtos')}>
          Limpar filtros
        </button>
      )}
      <button type="button" className="lj-btn-vinho lj-filtros__ver" onClick={() => setFiltersOpen(false)}>
        Ver {data?.total ?? 0} produtos
      </button>
    </aside>
  );

  return (
    <div className="lj-catalogo">
      <nav className="lj-trilha" aria-label="Você está em">
        <Link to="/loja"><Icon name="home" /> Início</Link>
        <Icon name="chevron-right" className="lj-trilha__sep" />
        {categoryName ? (
          <>
            <Link to="/loja/produtos">Produtos</Link>
            <Icon name="chevron-right" className="lj-trilha__sep" />
            <strong>{categoryName}</strong>
          </>
        ) : (
          <strong>Produtos</strong>
        )}
      </nav>
      <div className="lj-catalogo__corpo">
        {sidebar}
        {filtersOpen && <div className="lj-filtros__fundo" onClick={() => setFiltersOpen(false)} />}
        <section className="lj-catalogo__lista">
          <header className="lj-catalogo__cab" style={{ backgroundImage: `url(${banner})` }}>
            <h1>{title}</h1>
            <p>Encontre a semi joia perfeita para o seu estilo</p>
          </header>
          <div className="lj-ferramentas">
            <span className="lj-ferramentas__total" aria-live="polite">
              {data ? (data.total ? `Exibindo ${from} – ${to} de ${data.total} produtos` : 'Nenhum produto encontrado') : 'Carregando…'}
            </span>
            <button type="button" className="lj-ferramentas__filtrar" onClick={() => setFiltersOpen(true)}>
              <Icon name="sliders" /> Filtrar{activeCount ? ` (${activeCount})` : ''}
            </button>
            <label className="lj-ordem">
              <span>Ordenar por:</span>
              <select value={filters.ordem ?? 'relevancia'} onChange={(e) => update({ ordem: e.target.value === 'relevancia' ? undefined : e.target.value })}>
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <div className="lj-vista" role="group" aria-label="Modo de exibição">
              <button type="button" className={layout === 'grade' ? 'is-on' : ''} aria-pressed={layout === 'grade'} aria-label="Grade" onClick={() => setLayoutPersist('grade')}>
                <Icon name="grid" />
              </button>
              <button type="button" className={layout === 'lista' ? 'is-on' : ''} aria-pressed={layout === 'lista'} aria-label="Lista" onClick={() => setLayoutPersist('lista')}>
                <Icon name="list" />
              </button>
            </div>
          </div>

          {error ? (
            <div className="lj-vazio">
              <h2>Não encontramos esta página</h2>
              <Link to="/loja/produtos" className="lj-btn-vinho">Ver todos os produtos</Link>
            </div>
          ) : (
            <div className={`${layout === 'lista' ? 'lj-listagem' : 'lj-grade lj-grade--catalogo'} ${isFetching && !isLoading ? 'is-carregando' : ''}`}>
              {isLoading
                ? Array.from({ length: 12 }, (_, i) => <CardSkeleton key={i} />)
                : data!.data.map((p) => <ProductCard key={p.id} p={p} layout={layout} />)}
            </div>
          )}
          {data && data.total === 0 && (
            <div className="lj-vazio">
              <p>Tente remover alguns filtros ou buscar por outro termo.</p>
              <button type="button" className="lj-btn-vinho" onClick={() => nav('/loja/produtos')}>Limpar filtros</button>
            </div>
          )}
          {data && data.last_page > 1 && (
            <nav className="lj-paginas" aria-label="Páginas">
              {Array.from({ length: data.last_page }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  className={n === data.current_page ? 'is-on' : ''}
                  aria-current={n === data.current_page ? 'page' : undefined}
                  onClick={() => {
                    update({ page: n > 1 ? String(n) : undefined });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  {n}
                </button>
              ))}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
