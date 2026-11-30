import { useCustomer } from './account';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from './Icon';
import type { IconName } from './icons-data';
import { useStoreConfig, type StoreConfig } from './api';
import { useCart } from './cart';
import { brl, whatsappLink } from './format';

const PROMO_ICONS: IconName[] = ['truck', 'card', 'shield', 'diamond', 'gift'];

export function categoryIcon(slug: string): IconName {
  if (slug.startsWith('colar')) return 'colar';
  if (slug.startsWith('brinco')) return 'brinco';
  if (slug.startsWith('pulseira')) return 'pulseira';
  if (slug.startsWith('ane')) return 'anel';
  if (slug.startsWith('tornozeleira')) return 'tornozeleira';
  if (slug.includes('kit')) return 'gift';
  return 'diamond';
}

function promoIcon(msg: string, i: number): IconName {
  const m = msg.toLowerCase();
  if (m.includes('frete')) return 'truck';
  if (m.includes('juros') || m.includes('parcel') || m.includes('cart')) return 'card';
  if (m.includes('garantia')) return 'shield';
  if (m.includes('presente') || m.includes('embalagem')) return 'gift';
  return PROMO_ICONS[i % PROMO_ICONS.length];
}

export function Logo({ cfg }: { cfg?: StoreConfig }) {
  const name = cfg?.store_name ?? 'Luxo Semi Joias';
  const [first, ...rest] = name.split(' ');
  return (
    <Link to="/loja" className="lj-logo" aria-label={`${name}, página inicial`}>
      {cfg?.logo_url ? <img src={cfg.logo_url} alt="" className="lj-logo__img" /> : <Icon name="diamond-logo" className="lj-logo__ico" />}
      <span className="lj-logo__texto">
        <span className="lj-logo__a">{first}</span>
        {rest.length > 0 && <span className="lj-logo__b">{rest.join(' ')}</span>}
      </span>
    </Link>
  );
}

function PromoBar({ cfg }: { cfg?: StoreConfig }) {
  const msgs = cfg?.promo_messages ?? [];
  if (!msgs.length) return null;
  return (
    <div className="lj-promo">
      <ul className="lj-promo__lista">
        {msgs.map((m, i) => (
          <li key={m + i} className="lj-promo__item">
            <Icon name={promoIcon(m, i)} className="lj-promo__ico" />
            <span>{m}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SearchForm({ className = '' }: { className?: string }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => {
    setQ(params.get('q') ?? '');
  }, [params]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    nav(term ? `/loja/produtos?q=${encodeURIComponent(term)}` : '/loja/produtos');
  };
  return (
    <form className={`lj-busca ${className}`} role="search" onSubmit={submit}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar produtos (ex.: colar, brinco, pulseira...)"
        aria-label="Buscar produtos"
        maxLength={100}
      />
      <button type="submit" aria-label="Buscar">
        <Icon name="search" />
      </button>
    </form>
  );
}

function CategoryMenu({ cfg, onNavigate }: { cfg?: StoreConfig; onNavigate?: () => void }) {
  const cats = cfg?.categories ?? [];
  return (
    <ul className="lj-cats__lista">
      {cats.map((c) => (
        <li key={c.slug}>
          <NavLink to={`/loja/categoria/${c.slug}`} className="lj-cats__link" onClick={onNavigate}>
            <Icon name={categoryIcon(c.slug)} className="lj-cats__ico" />
            {c.name}
          </NavLink>
        </li>
      ))}
      <li>
        <Link to="/loja/produtos?promocao=1" className="lj-cats__link" onClick={onNavigate}>
          <Icon name="percent" className="lj-cats__ico" />
          Promoções
        </Link>
      </li>
      <li>
        <Link to="/loja/produtos?ordem=novidades" className="lj-cats__link" onClick={onNavigate}>
          <Icon name="sparkle" className="lj-cats__ico" />
          Novidades
        </Link>
      </li>
    </ul>
  );
}

function AllCategories({ cfg }: { cfg?: StoreConfig }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [loc]);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div className="lj-todas" ref={ref}>
      <button type="button" className="lj-todas__btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="menu" className="lj-todas__ico" />
        Todas as Categorias
      </button>
      {open && (
        <div className="lj-todas__painel">
          <Link to="/loja/produtos" className="lj-todas__item">Todos os produtos</Link>
          {(cfg?.categories ?? []).map((c) => (
            <Link key={c.slug} to={`/loja/categoria/${c.slug}`} className="lj-todas__item">
              <Icon name={categoryIcon(c.slug)} className="lj-todas__item-ico" />
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Header({ cfg }: { cfg?: StoreConfig }) {
  const { count, favorites } = useCart();
  const { customer } = useCustomer();
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setDrawer(false);
  }, [loc]);
  useEffect(() => {
    document.body.style.overflow = drawer ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [drawer]);

  return (
    <header className="lj-topo">
      <PromoBar cfg={cfg} />
      <div className="lj-cab">
        <div className="lj-cab__linha">
          <button type="button" className="lj-cab__menu" aria-label="Abrir menu" onClick={() => setDrawer(true)}>
            <Icon name="menu" />
          </button>
          <Logo cfg={cfg} />
          <SearchForm className="lj-busca--desk" />
          <div className="lj-acoes">
            <Link to="/loja/conta" className="lj-acao lj-acao--conta">
              <Icon name="user" className="lj-acao__ico" />
              <span className="lj-acao__txt">
                {customer ? (<><strong>Olá, {customer.name.trim().split(/\s+/)[0]}</strong><span>Minha conta</span></>) : (<><strong>Entrar</strong><span>ou Cadastrar</span></>)}
              </span>
            </Link>
            <Link to="/loja/favoritos" className="lj-acao lj-acao--col" aria-label={`Favoritos (${favorites.length})`}>
              <span className="lj-acao__icone">
                <Icon name="heart" className="lj-acao__ico" />
                <span className="lj-badge">{favorites.length}</span>
              </span>
              <span className="lj-acao__rot">Favoritos</span>
            </Link>
            <Link to="/loja/carrinho" className="lj-acao lj-acao--col" aria-label={`Carrinho (${count} itens)`}>
              <span className="lj-acao__icone">
                <Icon name="cart" className="lj-acao__ico" />
                <span className="lj-badge">{count}</span>
              </span>
              <span className="lj-acao__rot">Carrinho</span>
            </Link>
          </div>
        </div>
        <SearchForm className="lj-busca--mob" />
        <nav className="lj-cats" aria-label="Categorias">
          <AllCategories cfg={cfg} />
          <div className="lj-cats__trilho">
            <CategoryMenu cfg={cfg} />
          </div>
        </nav>
      </div>

      {drawer && (
        <div className="lj-gaveta" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="lj-gaveta__fundo" onClick={() => setDrawer(false)} />
          <div className="lj-gaveta__painel">
            <div className="lj-gaveta__topo">
              <Logo cfg={cfg} />
              <button type="button" className="lj-gaveta__fechar" aria-label="Fechar menu" onClick={() => setDrawer(false)}>
                <Icon name="x" />
              </button>
            </div>
            <Link to="/loja/produtos" className="lj-gaveta__todos">Todos os produtos</Link>
            <CategoryMenu cfg={cfg} onNavigate={() => setDrawer(false)} />
            <div className="lj-gaveta__rodape">
              <Link to="/loja/conta">{customer ? 'Minha conta' : 'Entrar ou cadastrar'}</Link>
              <Link to="/loja/favoritos">Favoritos</Link>
              <Link to="/loja/contato">Contato</Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function Footer({ cfg }: { cfg?: StoreConfig }) {
  const { customer } = useCustomer();
  const wa = whatsappLink(cfg?.whatsapp, cfg?.whatsapp_message ?? '');
  return (
    <footer className="lj-rodape">
      <div className="lj-rodape__grade">
        <div className="lj-rodape__marca">
          <Logo cfg={cfg} />
          <p>Semi joias com acabamento de alta qualidade, garantia e embalagem especial para presente.</p>
        </div>
        <div>
          <h3>Institucional</h3>
          <Link to="/loja/contato">Fale conosco</Link>
          <Link to="/loja/trocas-e-devolucoes">Trocas e devoluções</Link>
          <Link to="/loja/privacidade">Política de privacidade</Link>
          <Link to="/loja/termos">Termos de uso</Link>
        </div>
        <div>
          <h3>Minha conta</h3>
          <Link to="/loja/conta">{customer ? 'Meus pedidos' : 'Entrar ou cadastrar'}</Link>
          <Link to="/loja/favoritos">Favoritos</Link>
          <Link to="/loja/carrinho">Carrinho</Link>
          <Link to="/loja/rastreio">Rastrear pedido</Link>
        </div>
        <div>
          <h3>Atendimento</h3>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer">
              <Icon name="whatsapp" className="lj-rodape__ico" /> WhatsApp
            </a>
          )}
          {cfg?.contact_email && (
            <a href={`mailto:${cfg.contact_email}`}>
              <Icon name="mail" className="lj-rodape__ico" /> {cfg.contact_email}
            </a>
          )}
          {cfg?.instagram && (
            <a href={`https://instagram.com/${cfg.instagram.replace(/^@/, '')}`} target="_blank" rel="noopener noreferrer">
              <Icon name="instagram" className="lj-rodape__ico" /> @{cfg.instagram.replace(/^@/, '')}
            </a>
          )}
          <span className="lj-rodape__nota">Pagamento com Pix, cartão de crédito e boleto.</span>
        </div>
      </div>
      <div className="lj-rodape__base">
        © {new Date().getFullYear()} {cfg?.store_name ?? 'Luxo Semi Joias'}. Todos os direitos reservados.
      </div>
    </footer>
  );
}

function WhatsAppFloat({ cfg }: { cfg?: StoreConfig }) {
  const loc = useLocation();
  if (!cfg?.whatsapp) return null;
  const onProduct = loc.pathname.startsWith('/loja/produto/');
  const msg = onProduct ? `${cfg.whatsapp_message} Tenho uma dúvida sobre este produto: ${window.location.href}` : cfg.whatsapp_message;
  const href = whatsappLink(cfg.whatsapp, msg)!;
  return (
    <a className="lj-whats" href={href} target="_blank" rel="noopener noreferrer" aria-label="Atendimento pelo WhatsApp">
      <Icon name="whatsapp" />
    </a>
  );
}

function AddedToast() {
  const { lastAdded, dismissAdded, subtotal } = useCart();
  useEffect(() => {
    if (!lastAdded) return;
    const t = setTimeout(dismissAdded, 4500);
    return () => clearTimeout(t);
  }, [lastAdded, dismissAdded]);
  if (!lastAdded) return null;
  return (
    <div className="lj-toast" role="status">
      {lastAdded.image && <img src={lastAdded.image} alt="" />}
      <div className="lj-toast__txt">
        <strong>Adicionado ao carrinho</strong>
        <span>{lastAdded.name}</span>
        <span className="lj-toast__sub">Subtotal: {brl(subtotal)}</span>
      </div>
      <Link to="/loja/carrinho" className="lj-toast__btn" onClick={dismissAdded}>Ver carrinho</Link>
      <button type="button" className="lj-toast__x" aria-label="Fechar" onClick={dismissAdded}>
        <Icon name="x" />
      </button>
    </div>
  );
}

export default function Shell() {
  const { data: cfg, error } = useStoreConfig();
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  if (error) {
    return (
      <div className="lj lj-fechada">
        <Icon name="diamond-logo" className="lj-fechada__ico" />
        <h1>Loja em preparação</h1>
        <p>Estamos finalizando a vitrine. Volte em breve!</p>
      </div>
    );
  }
  return (
    <div className="lj">
      <a href="#conteudo" className="lj-pular">Pular para o conteúdo</a>
      <Header cfg={cfg} />
      <main id="conteudo" className="lj-main">
        <Outlet context={cfg} />
      </main>
      <Footer cfg={cfg} />
      <WhatsAppFloat cfg={cfg} />
      <AddedToast />
    </div>
  );
}
