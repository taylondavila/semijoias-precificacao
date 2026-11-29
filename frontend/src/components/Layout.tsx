import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, Gem, Layers, Calculator, Boxes, Tags, FileBarChart, Settings, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/hooks';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/materiais', label: 'Materiais', icon: Gem },
  { to: '/produtos', label: 'Montagem', icon: Layers },
  { to: '/calculadora', label: 'Calculadora', icon: Calculator },
  { to: '/estoque', label: 'Estoque', icon: Boxes },
  { to: '/precos', label: 'Tabela de preços', icon: Tags },
  { to: '/relatorios', label: 'Relatórios', icon: FileBarChart },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
];
const MOBILE_MAIN = ['/', '/materiais', '/produtos', '/calculadora'];

function Brand() {
  const { data } = useSettings();
  return (
    <div className="flex items-center gap-3">
      {data?.logo_url ? (
        <img src={data.logo_url} alt="" className="size-10 rounded-full object-cover ring-1 ring-gold-300" />
      ) : (
        <div className="grid size-10 place-items-center rounded-full bg-gold-300/25 text-gold-600 ring-1 ring-gold-300">
          <Gem size={18} />
        </div>
      )}
      <div className="leading-tight">
        <div className="font-serif text-lg font-semibold">{data?.store_name ?? 'Semi Joias'}</div>
        <div className="text-[11px] uppercase tracking-[0.18em] text-gold-600">Precificação</div>
      </div>
    </div>
  );
}

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${isActive ? 'bg-gold-300/20 text-gold-700 font-medium' : 'text-ink/80 hover:bg-sand-50'}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-full lg:flex">
      {/* Menu lateral (desktop) */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sand-100 bg-white/70 p-4 lg:flex">
        <Brand />
        <nav className="mt-8 flex flex-1 flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon size={18} strokeWidth={1.6} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-sand-100 pt-3 text-xs text-muted">
          <div className="truncate px-3">{user?.email}</div>
          <button onClick={logout} className="btn-ghost mt-1 w-full justify-start text-muted">
            <LogOut size={16} /> Sair
          </button>
        </div>
      </aside>

      {/* Topo (celular/tablet) */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-sand-100 bg-ivory/90 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <button className="btn-ghost p-2" onClick={() => setOpen(true)} aria-label="Menu">
          <Menu />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 bg-ink/30 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute right-0 top-0 h-full w-72 bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-6 flex justify-end">
              <button className="btn-ghost p-2" onClick={() => setOpen(false)} aria-label="Fechar">
                <X />
              </button>
            </div>
            <nav className="flex flex-col gap-1">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={linkCls} onClick={() => setOpen(false)}>
                  <Icon size={18} strokeWidth={1.6} /> {label}
                </NavLink>
              ))}
              <button onClick={logout} className="btn-ghost mt-4 justify-start text-muted">
                <LogOut size={16} /> Sair
              </button>
            </nav>
          </div>
        </div>
      )}

      <main className="print-full mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-10 lg:pt-10">
        <Outlet />
      </main>

      {/* Barra inferior (celular) */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-sand-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'text-gold-600' : 'text-muted'}`}>
            <Icon size={20} strokeWidth={1.6} />
            {label}
          </NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted">
          <Menu size={20} strokeWidth={1.6} />
          Mais
        </button>
      </nav>
    </div>
  );
}
