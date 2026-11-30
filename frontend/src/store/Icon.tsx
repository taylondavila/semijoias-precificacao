import { ICONS, type IconName } from './icons-data';

/** Ícone de traço da loja. Usa currentColor; o tamanho vem da classe ou de width/height. */
export function Icon({ name, className = '', size, title }: { name: IconName; className?: string; size?: number; title?: string }) {
  const i = ICONS[name];
  return (
    <svg
      viewBox={i.vb}
      width={size}
      height={size}
      className={`lj-icon ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={i.sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      dangerouslySetInnerHTML={{ __html: i.body }}
    />
  );
}
