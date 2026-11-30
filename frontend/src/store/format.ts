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

/** Campos de cadastro (checkout e Minha Conta). */
export const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
export const maskCpf = (v: string) => {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
};
export const maskPhone = (v: string) => {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
};
export function cpfValid(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (let t = 9; t < 11; t++) {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += Number(d[i]) * (t + 1 - i);
    if (Number(d[t]) !== ((10 * sum) % 11) % 10) return false;
  }
  return true;
}
