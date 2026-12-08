import Decimal from 'decimal.js';

/** Unidades de medida do estoque dos produtos (iguais às do servidor, App\Support\StockUnit). */
export const STOCK_UNITS: Record<string, string> = {
  UN: 'Unidade', PC: 'Peça', PAR: 'Par', PCT: 'Pacote', CX: 'Caixa', DZ: 'Dúzia',
  KG: 'Quilograma', G: 'Grama', M: 'Metro', CM: 'Centímetro', L: 'Litro', ML: 'Mililitro',
};
export const FRACTIONAL_UNITS = ['KG', 'G', 'M', 'CM', 'L', 'ML'];
export const UNIT_DECIMALS = 3;

export const allowsDecimals = (unit?: string | null) => FRACTIONAL_UNITS.includes(unit ?? 'UN');

/** Mensagem se a quantidade não combina com a unidade; nunca arredonda. */
export function qtyProblem(unit: string | null | undefined, value: string | number | null | undefined): string | null {
  if (value === '' || value === null || value === undefined) return null;
  let d: Decimal;
  try { d = new Decimal(String(value).replace(',', '.')); } catch { return 'Quantidade inválida.'; }
  const u = unit ?? 'UN';
  if (!allowsDecimals(u)) return d.isInteger() ? null : `${STOCK_UNITS[u] ?? u} (${u}) só aceita quantidades inteiras.`;
  return d.decimalPlaces() > UNIT_DECIMALS ? `Use no máximo ${UNIT_DECIMALS} casas decimais.` : null;
}

/** Quantidade com a unidade, sem perder casas: "10 UN", "12,5 M", "0,125 KG". */
export function formatQty(q: string | number | null | undefined, unit?: string | null): string {
  if (q === null || q === undefined || q === '') return '—';
  const n = new Decimal(q).toDecimalPlaces(4).toNumber();
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} ${unit ?? 'UN'}`;
}
