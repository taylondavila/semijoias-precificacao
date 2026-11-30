import Decimal from 'decimal.js';

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Formata valores decimais (string da API) em Real: R$ 1.234,56. */
export const brl = (v: Decimal.Value | null | undefined) => brlFmt.format(new Decimal(v ?? 0).toNumber()).replace(/ /g, ' ');

export const dec = (v: Decimal.Value | null | undefined) => new Decimal(v ?? 0);

export const productUrl = (slug: string) => `/loja/produto/${slug}`;
export const categoryUrl = (slug: string) => `/loja/categoria/${slug}`;

export const onlyDigits = (s: string) => s.replace(/\D/g, '');
export const maskCep = (s: string) => {
  const d = onlyDigits(s).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export function whatsappLink(phone: string | null | undefined, message: string) {
  if (!phone) return null;
  const digits = onlyDigits(phone);
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}
