import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Home, ShoppingBag, Puzzle, Calculator, Archive, ClipboardList, BarChart3, Settings, LogOut, Menu, X, Bell, Store, ChevronDown, Gem, ShoppingCart, Users, Landmark, HandCoins,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/hooks';
import { api } from '../lib/api';
import { HeaderSlotContext } from './ui';
import rings from '../assets/sidebar-rings.png';
import necklace from '../assets/topbar-necklace.png';

const NAV = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/materiais', label: 'Materiais', icon: ShoppingBag },
  { to: '/produtos', label: 'Montagem de Peças', short: 'Montagem', icon: Puzzle },
  { to: '/calculadora', label: 'Calculadora', icon: Calculator },
  { to: '/estoque', label: 'Estoque', icon: Archive },
  { to: '/precos', label: 'Tabela de Preços', icon: ClipboardList },
  { to: '/vendas', label: 'Vendas Presenciais', short: 'Vendas', icon: HandCoins },
  { to: '/pedidos', label: 'Pedidos da Loja', short: 'Pedidos', icon: ShoppingCart },
  { to: '/clientes', label: 'Clientes da Loja', short: 'Clientes', icon: Users },
  { to: '/financeiro', label: 'Financeiro', icon: Landmark },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
];
const MOBILE_MAIN = ['/', '/materiais', '/produtos', '/calculadora'];

function Diamond({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 3.5h12l4 5.5-10 12.5L2 9z" />
      <path d="M2 9h20M9 3.5 7.5 9 12 21.5 16.5 9 15 3.5M7.5 9 12 3.5 16.5 9" />
    </svg>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  const { data } = useSettings();
  return (
    <div className="flex items-center gap-3">
      {data?.logo_url ? (
        <img src={data.logo_url} alt="" className={`${compact ? 'size-9' : 'size-12'} rounded-full object-cover ring-1 ring-gold-300`} />
      ) : (
        <Diamond className={`${compact ? 'h-8 w-9' : 'h-11 w-12'} text-[#f0c862]`} />
      )}
      <div className={`font-serif font-semibold leading-[1.05] ${compact ? 'text-lg' : 'text-[27px]'}`}>
        Precifica<br />Semi Joias
      </div>
    </div>
  );
}

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `flex h-11 items-center gap-4 whitespace-nowrap rounded-lg px-5 text-[16px] transition ${
    isActive
      ? 'bg-gradient-to-b from-[#c99350] to-[#c48b44] text-white shadow-[inset_0_1px_0_rgba(255,228,180,0.45),0_2px_6px_rgba(0,0,0,0.18)] [&_svg]:text-white'
      : 'text-white/95 hover:bg-white/5 [&_svg]:text-[#f4d6b2]'
  }`;

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={linkCls} onClick={onNavigate}>
          <Icon size={21} strokeWidth={1.6} /> {label}
        </NavLink>
      ))}
    </nav>
  );
}

function StoreMenu() {
  const { data } = useSettings();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-12 min-w-52 items-center gap-3 rounded-full border border-white/90 bg-gradient-to-b from-[#fdf8f3] to-[#f8efe7] pl-4 pr-4 text-[15px] font-semibold shadow-[0_2px_8px_rgba(150,105,85,0.12)]"
      >
        <span className="grid size-8 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#c98a3a,#a8661f)] text-white">
          <Store size={17} strokeWidth={1.8} />
        </span>
        <span className="max-w-40 flex-1 truncate text-left">{data?.store_name || 'Minha Loja'}</span>
        <ChevronDown size={16} strokeWidth={2} />
      </button>
      {open && (
        <div className="card absolute right-0 top-14 z-40 w-60 p-2 text-sm">
          <div className="truncate px-3 py-2 text-muted">{user?.email}</div>
          <Link to="/configuracoes" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-sand-50">
            <Settings size={16} /> Configurações da loja
          </Link>
          <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-sand-50">
            <LogOut size={16} /> Sair
          </button>
        </div>
      )}
    </div>
  );
}

function AlertsBell() {
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<{ cards: Record<string, string | number> }>('/dashboard') });
  const n = Number(data?.cards.low_stock ?? 0) + Number(data?.cards.pricing_errors ?? 0);
  return (
    <Link
      to="/estoque"
      title={n ? `${n} alerta(s) de estoque ou precificação` : 'Sem alertas'}
      className="relative grid h-12 w-[72px] place-items-center rounded-full border border-white/90 bg-gradient-to-b from-[#fdf8f3] to-[#f8efe7] text-[#9a6424] shadow-[0_2px_8px_rgba(150,105,85,0.12)]"
    >
      <Bell size={24} strokeWidth={1.6} />
      {n > 0 && <span className="absolute right-[22px] top-[10px] size-2.5 rounded-full bg-[#e7863a]" />}
    </Link>
  );
}

export default function Layout() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);

  return (
    <HeaderSlotContext.Provider value={slot}>
      <div className="min-h-full lg:flex">
        {/* Menu lateral (desktop) */}
        <aside
          className={`no-print sticky top-0 hidden h-screen w-[259px] shrink-0 flex-col overflow-hidden bg-[radial-gradient(120%_40%_at_0%_0%,rgba(120,66,82,0.55),transparent_70%),linear-gradient(180deg,#5c323e_0%,#4a2731_18%,#41222b_45%)] text-white ${collapsed ? 'lg:hidden' : 'lg:flex'}`}
        >
          <img src={rings} alt="" className="pointer-events-none absolute bottom-0 left-0 w-full [mask-image:linear-gradient(180deg,transparent_0%,#000_28%)]" />
          <div className="relative px-9 pb-7 pt-6"><Brand /></div>
          <div className="relative px-2.5"><SideNav /></div>
        </aside>

        {/* Topo (celular/tablet) */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-wine-900 px-4 py-3 text-white lg:hidden">
          <Brand compact />
          <button className="rounded-lg p-2 hover:bg-white/10" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu />
          </button>
        </header>

        {open && (
          <div className="fixed inset-0 z-50 bg-ink/30 lg:hidden" onClick={() => setOpen(false)}>
            <div className="absolute right-0 top-0 h-full w-72 bg-wine-900 p-3 text-white shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex justify-end">
                <button className="rounded-lg p-2 hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Fechar">
                  <X />
                </button>
              </div>
              <SideNav onNavigate={() => setOpen(false)} />
              <button onClick={logout} className="mt-4 flex items-center gap-3 px-5 py-2 text-sm text-white/80">
                <LogOut size={16} /> Sair
              </button>
            </div>
          </div>
        )}

        <main className="print-full w-full min-w-0 flex-1 px-4 pb-28 pt-4 sm:px-6 lg:px-5 lg:pb-6 lg:pt-3">
          {/* Barra do topo: título da página (via PageHeader) + alertas + loja */}
          <div className="no-print mb-3 flex items-center gap-4 lg:min-h-[66px]">
            <button
              className="hidden rounded-lg p-1.5 text-[#8a5a28] hover:bg-sand-50 lg:block"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Mostrar menu' : 'Esconder menu'}
            >
              <Menu size={26} strokeWidth={1.8} />
            </button>
            <div ref={setSlot} className="min-w-0 flex-1" />
            <div className="relative hidden items-center gap-4 lg:flex">
              <img
                src={necklace}
                alt=""
                className="pointer-events-none absolute -top-[21px] right-full mr-16 hidden w-[230px] max-w-none select-none [mask-image:radial-gradient(60%_90%_at_50%_25%,#000_55%,transparent_100%)] min-[1440px]:block"
              />
              <AlertsBell />
              <StoreMenu />
            </div>
          </div>
          <Outlet />
        </main>

        {/* Barra inferior (celular) */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-sand-100 bg-cream/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map(({ to, label, short, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'text-gold-600' : 'text-muted'}`}>
              <Icon size={20} strokeWidth={1.6} />
              {short ?? label}
            </NavLink>
          ))}
          <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted">
            <Gem size={20} strokeWidth={1.6} />
            Mais
          </button>
        </nav>
      </div>
    </HeaderSlotContext.Provider>
  );
}
