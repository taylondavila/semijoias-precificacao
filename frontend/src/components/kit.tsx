import type { ReactNode } from 'react';
import { Gem } from 'lucide-react';

/** Título de painel no estilo do mock: ícone dourado + título (+ subtítulo opcional) e ações à direita. */
export function PanelTitle({ icon, children, subtitle, tone = 'text-[#c98a3b]', right, size = 'md' }: {
  icon: ReactNode; children: ReactNode; subtitle?: ReactNode; tone?: string; right?: ReactNode; size?: 'md' | 'lg';
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`shrink-0 ${tone}`}>{icon}</span>
        <div className="min-w-0">
          <h2 className={`font-semibold leading-tight ${size === 'lg' ? 'text-[22px]' : 'text-[18px]'}`}>{children}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-ink/80">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Thumb({ src, className = 'h-9 w-16' }: { src?: string | null; className?: string }) {
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded-md bg-[#f6eee8] object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-md bg-[#f6eee8] text-gold-400`}>
      <Gem size={16} strokeWidth={1.5} />
    </span>
  );
}

export function Kpi({ icon, label, value, children, valueCls = '', inline = false }: {
  icon: ReactNode; label: ReactNode; value: string; children?: ReactNode; valueCls?: string; inline?: boolean;
}) {
  return (
    <div className="card flex items-start gap-5 px-5 py-4">
      <span className="mt-0.5 text-[#c78a3f]">{icon}</span>
      <div className="min-w-0">
        <div className="text-[15px] leading-snug text-ink">{label}</div>
        <div className={inline ? 'mt-1 flex flex-wrap items-center gap-3' : ''}>
          <div className={`${inline ? '' : 'mt-2'} text-2xl font-bold tabular-nums tracking-tight xl:text-[26px] ${valueCls}`}>{value}</div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Rótulo de campo no estilo do mock ("Nome do produto *"). */
export function FormField({ label, required, optional, error, hint, children, className = '' }: {
  label: ReactNode; required?: boolean; optional?: boolean; error?: string; hint?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-[15px] font-medium text-ink">
        {label}
        {required && <span className="text-bad"> *</span>}
        {optional && <span className="font-normal text-ink/80"> (opcional)</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-bad">{error}</span>}
    </label>
  );
}

/** Ícone dourado dentro do campo, à esquerda. O campo filho deve ter padding-left (pl-11). */
export function WithIcon({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-[#c98a3b]">{icon}</span>
      {children}
    </div>
  );
}

export function Pill({ children, tone = 'good' }: { children: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'gold' }) {
  const t = {
    good: 'bg-[#e3f1d6] text-good',
    bad: 'bg-red-50 text-bad',
    warn: 'bg-amber-50 text-amber-800',
    gold: 'bg-[#fbe0c4] text-ink',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-3 py-0.5 font-semibold tabular-nums ${t}`}>{children}</span>;
}

export function CategoryChip({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-md bg-[#fbe0c4] px-2.5 py-0.5 text-[13px] font-medium">{children}</span>;
}
