import { createContext, useContext, useEffect, useState, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { X, Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { ApiError } from '../lib/api';
import { parseBR } from '../lib/pricing';

/** Onde o título da página aparece: dentro da barra do topo (Layout). */
export const HeaderSlotContext = createContext<HTMLElement | null>(null);

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const slot = useContext(HeaderSlotContext);
  const heading = (
    <div className="min-w-0">
      <h1 className="truncate text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[31px]">{title}</h1>
      {subtitle && <p className="mt-0.5 text-sm text-ink/80 sm:text-[17px]">{subtitle}</p>}
    </div>
  );
  return (
    <>
      {slot ? createPortal(heading, slot) : <div className="mb-6">{heading}</div>}
      {actions && <div className="no-print mb-5 flex flex-wrap justify-end gap-2">{actions}</div>}
    </>
  );
}

export function Card({ title, description, children, className = '', actions }: { title?: ReactNode; description?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className={`mb-3 flex justify-between gap-2 ${description ? 'items-start' : 'items-center'}`}>
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'gold' | 'good' | 'bad' }) {
  const tones = { default: 'text-ink', gold: 'text-gold-600', good: 'text-good', bad: 'text-bad' };
  return (
    <div className="card p-4">
      <div className="text-sm text-ink">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums sm:text-3xl ${tones[tone]}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function Field({ label, error, hint, children, className = '' }: { label: string; error?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-700">{error}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input ${props.className ?? ''}`} />;
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`input ${props.className ?? ''}`}>
      {children}
    </select>
  );
}

/** Campo numérico que aceita vírgula ("18,50"). Valor externo e interno em string com ponto. */
export function NumInput({ value, onChange, prefix, suffix, ...rest }: { value: string; onChange: (v: string) => void; prefix?: string; suffix?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const toDisplay = (v: string) => (v === '' || v == null ? '' : (parseBR(v)?.toString() ?? String(v)).replace('.', ','));
  const [text, setText] = useState(toDisplay(value));
  useEffect(() => {
    const parsed = parseBR(text);
    if ((parsed?.toString() ?? '') !== (value === '' || value == null ? '' : parseBR(value)?.toString() ?? '')) setText(toDisplay(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] text-ink">{prefix}</span>}
      <input
        inputMode="decimal"
        {...rest}
        className={`input tabular-nums ${prefix ? 'pl-10' : ''} ${suffix ? (suffix.length > 4 ? 'pr-20' : 'pr-10') : ''} ${rest.className ?? ''}`}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.,-]/g, '');
          setText(t);
          const d = parseBR(t);
          onChange(d ? d.toString() : '');
        }}
      />
      {suffix && <span className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-sm ${suffix.length > 4 ? 'rounded bg-[#fbe6c8] px-2.5 py-1 text-ink' : 'pr-1 text-muted'}`}>{suffix}</span>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={`card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-xl'}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <button className="btn-ghost p-2" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'gold' | 'good' | 'bad' | 'warn' }) {
  const t = {
    neutral: 'bg-sand-50 text-muted border-sand-100',
    gold: 'bg-gold-300/20 text-gold-700 border-gold-300/40',
    good: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    bad: 'bg-red-50 text-red-700 border-red-100',
    warn: 'bg-amber-50 text-amber-800 border-amber-100',
  };
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${t[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-sand-200 p-8 text-center text-sm text-muted">{children}</div>;
}

export function Spinner() {
  return (
    <div className="flex justify-center p-10 text-gold-500">
      <Loader2 className="animate-spin" />
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error as ApiError;
  const details = e.errors ? Object.values(e.errors).flat() : [];
  return (
    <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-800">
      {e.message}
      {details.length > 1 && (
        <ul className="mt-1 list-disc pl-5">
          {details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const fieldError = (error: unknown, field: string) => (error instanceof ApiError ? error.first(field) : undefined);

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-gold-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
