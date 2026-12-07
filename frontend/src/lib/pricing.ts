import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type Num = Decimal.Value;
export type TipoCalculo = 'metro' | 'pacote' | 'unidade' | 'personalizado';
export type MetodoLucro = 'markup' | 'margem';
export type ModoDespesa = 'fixo' | 'percentual_venda';

export class PricingError extends Error {}

export const D = (v: Num | null | undefined) => new Decimal(v ?? 0);

/** Converte texto em formato brasileiro ("1.234,56" ou "18,5") para Decimal. */
export function parseBR(input: string | number | null | undefined): Decimal | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? new Decimal(input) : null;
  let s = input.trim().replace(/\s|R\$/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  try {
    const d = new Decimal(s);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export const round2 = (v: Num) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const round4 = (v: Num) => D(v).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function formatBRL(v: Num | null | undefined, currency = 'BRL'): string {
  if (v === null || v === undefined) return '—';
  const d = D(v);
  if (!d.isFinite()) return '—';
  const f = currency === 'BRL' ? brl : new Intl.NumberFormat('pt-BR', { style: 'currency', currency });
  return f.format(round2(d).toNumber());
}
export function formatPct(v: Num | null | undefined, casas = 1): string {
  if (v === null || v === undefined) return '—';
  const d = D(v);
  if (!d.isFinite()) return '—';
  return `${d.toDecimalPlaces(casas).toNumber().toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}
export function formatNum(v: Num | null | undefined, casas = 2): string {
  if (v === null || v === undefined) return '—';
  return D(v).toDecimalPlaces(casas).toNumber().toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

function positivo(v: Num, campo: string): Decimal {
  const d = D(v);
  if (!d.isFinite() || d.lte(0)) throw new PricingError(`${campo} deve ser maior que zero.`);
  return d;
}
function naoNegativo(v: Num, campo: string): Decimal {
  const d = D(v);
  if (!d.isFinite() || d.lt(0)) throw new PricingError(`${campo} não pode ser negativo.`);
  return d;
}

// ---------- Custos de materiais ----------

/** Custo = (custo por metro / 100) × comprimento em cm */
export function custoPorMetro(custoMetro: Num, cm: Num): Decimal {
  return naoNegativo(custoMetro, 'Custo por metro').div(100).mul(naoNegativo(cm, 'Comprimento'));
}
/** Custo por cm a partir do custo por metro */
export const custoPorCm = (custoMetro: Num) => naoNegativo(custoMetro, 'Custo por metro').div(100);

/** Custo por peça = custo do pacote / quantidade de peças */
export function custoPorPacote(custoPacote: Num, qtdPecas: Num): Decimal {
  return naoNegativo(custoPacote, 'Custo do pacote').div(positivo(qtdPecas, 'Quantidade de peças no pacote'));
}

/** Custo unitário = custo total / quantidade */
export function custoPorUnidade(custoTotal: Num, qtd: Num): Decimal {
  return naoNegativo(custoTotal, 'Custo').div(positivo(qtd, 'Quantidade'));
}

export interface MaterialCalcInput {
  tipo_calculo: TipoCalculo;
  custo_metro?: Num | null;
  qtd_pecas_pacote?: Num | null;
  custo_pacote?: Num | null;
  custo_unitario?: Num | null;
  quantidade_adquirida?: Num | null;
  custo_compra?: Num | null;
}

/**
 * Custo por unidade de consumo do material:
 * - metro: custo por cm (componentes informam quantidade em cm)
 * - pacote: custo por peça
 * - unidade: custo unitário
 * - personalizado: custo / quantidade na unidade escolhida
 */
export function custoUnitarioMaterial(m: MaterialCalcInput): Decimal {
  switch (m.tipo_calculo) {
    case 'metro':
      return custoPorCm(m.custo_metro ?? 0);
    case 'pacote':
      return custoPorPacote(m.custo_pacote ?? 0, m.qtd_pecas_pacote ?? 0);
    case 'unidade':
      if (m.custo_unitario !== null && m.custo_unitario !== undefined && m.custo_unitario !== '')
        return naoNegativo(m.custo_unitario, 'Custo unitário');
      return custoPorUnidade(m.custo_compra ?? 0, m.quantidade_adquirida ?? 0);
    case 'personalizado':
      return custoPorUnidade(m.custo_compra ?? 0, m.quantidade_adquirida ?? 0);
  }
}

/** Custo médio ponderado após uma entrada de estoque. */
export function custoMedio(qtdAtual: Num, custoAtual: Num, qtdEntrada: Num, custoEntrada: Num): Decimal {
  const qa = Decimal.max(D(qtdAtual), 0);
  const qe = positivo(qtdEntrada, 'Quantidade da entrada');
  const total = qa.add(qe);
  return qa.mul(D(custoAtual)).add(qe.mul(naoNegativo(custoEntrada, 'Custo da entrada'))).div(total);
}

// ---------- Montagem ----------

export interface ComponenteCalc {
  quantidade: Num;
  custo_unitario: Num;
}
export function custoComponente(c: ComponenteCalc): Decimal {
  return naoNegativo(c.quantidade, 'Quantidade do componente').mul(D(c.custo_unitario));
}
export function custoMontagem(componentes: ComponenteCalc[]): Decimal {
  return componentes.reduce((acc, c) => acc.add(custoComponente(c)), new Decimal(0));
}

// ---------- Precificação ----------

export interface Despesa {
  modo: ModoDespesa;
  /** fixo: R$ por unidade; percentual_venda: % sobre o preço de venda */
  valor: Num;
}

export function somarDespesas(despesas: Despesa[] = []) {
  let fixas = new Decimal(0);
  let pct = new Decimal(0);
  for (const d of despesas) {
    if (d.modo === 'fixo') fixas = fixas.add(naoNegativo(d.valor, 'Despesa fixa'));
    else pct = pct.add(naoNegativo(d.valor, 'Despesa percentual'));
  }
  return { fixas, pct };
}

export interface PrecoInput {
  /** custo dos materiais por unidade */
  custo: Num;
  /** custo adicional fixo por unidade (além das despesas) */
  custoAdicional?: Num;
  despesas?: Despesa[];
  metodo: MetodoLucro;
  /** markup % ou margem % conforme o método */
  taxa: Num;
  quantidade?: Num;
  /** preço definido manualmente: prevalece sobre o calculado */
  precoManual?: Num | null;
}

export interface PrecoResultado {
  custoUnitario: Decimal; // materiais + custo adicional + despesas fixas
  custoMateriais: Decimal;
  despesasFixas: Decimal;
  despesasPctPercentual: Decimal; // soma em %
  quantidade: Decimal;
  custoTotal: Decimal;
  precoCalculado: Decimal | null;
  precoUnitario: Decimal; // arredondado 2 casas
  precoManual: boolean;
  precoTotal: Decimal;
  despesasPctValor: Decimal; // R$ por unidade
  lucroUnitario: Decimal;
  lucroTotal: Decimal;
  margemReal: Decimal | null; // %
  markupReal: Decimal | null; // %
}

/**
 * Markup (lucro sobre o custo):  preço = base × (1 + markup) / (1 − p)
 * Margem (lucro sobre a venda):  preço = base / (1 − margem − p)
 * base = custo + custo adicional + despesas fixas; p = despesas % sobre a venda.
 * Despesas percentuais entram no divisor, não como acréscimo ao custo.
 */
export function calcularPreco(input: PrecoInput): PrecoResultado {
  const custoMateriais = naoNegativo(input.custo, 'Custo');
  const adicional = naoNegativo(input.custoAdicional ?? 0, 'Custo adicional');
  const { fixas, pct } = somarDespesas(input.despesas);
  const base = custoMateriais.add(adicional).add(fixas);
  const p = pct.div(100);
  const taxa = D(input.taxa);
  const quantidade = input.quantidade === undefined ? new Decimal(1) : positivo(input.quantidade, 'Quantidade produzida');

  if (!taxa.isFinite()) throw new PricingError('Informe uma taxa de lucro válida.');
  if (taxa.lt(0)) throw new PricingError('A taxa de lucro não pode ser negativa.');

  let precoCalculado: Decimal | null = null;
  if (input.metodo === 'markup') {
    const den = new Decimal(1).sub(p);
    if (den.lte(0)) throw new PricingError('As despesas sobre a venda devem somar menos de 100%.');
    precoCalculado = base.mul(new Decimal(1).add(taxa.div(100))).div(den);
  } else {
    const den = new Decimal(1).sub(taxa.div(100)).sub(p);
    if (den.lte(0)) {
      if (base.gt(0) || input.precoManual == null)
        throw new PricingError('Margem + despesas sobre a venda devem ser menores que 100%.');
    } else {
      precoCalculado = base.div(den);
    }
  }

  const manual = input.precoManual !== null && input.precoManual !== undefined && input.precoManual !== '';
  const precoUnitario = manual ? round2(naoNegativo(input.precoManual!, 'Preço manual')) : round2(precoCalculado ?? 0);
  const despesasPctValor = precoUnitario.mul(p);
  const lucroUnitario = precoUnitario.sub(base).sub(despesasPctValor);

  return {
    custoUnitario: base,
    custoMateriais,
    despesasFixas: fixas,
    despesasPctPercentual: pct,
    quantidade,
    custoTotal: base.mul(quantidade),
    precoCalculado,
    precoUnitario,
    precoManual: manual,
    precoTotal: precoUnitario.mul(quantidade),
    despesasPctValor,
    lucroUnitario,
    lucroTotal: lucroUnitario.mul(quantidade),
    margemReal: precoUnitario.gt(0) ? lucroUnitario.div(precoUnitario).mul(100) : null,
    markupReal: base.gt(0) ? lucroUnitario.div(base).mul(100) : null,
  };
}

/** Versão que não lança erro: devolve { erro } para uso direto na interface. */
export function tentarCalcularPreco(input: PrecoInput): { ok: true; r: PrecoResultado } | { ok: false; erro: string } {
  try {
    return { ok: true, r: calcularPreco(input) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

/** Custo por unidade de consumo calculado ao vivo no formulário, sem lançar erro. */
export function tentarCusto(m: MaterialCalcInput): { ok: true; v: Decimal } | { ok: false; erro: string } {
  try {
    const temDados =
      (m.tipo_calculo === 'metro' && m.custo_metro) ||
      (m.tipo_calculo === 'pacote' && m.custo_pacote && m.qtd_pecas_pacote) ||
      (m.tipo_calculo === 'unidade' && (m.custo_unitario || (m.custo_compra && m.quantidade_adquirida))) ||
      (m.tipo_calculo === 'personalizado' && m.custo_compra && m.quantidade_adquirida);
    if (!temDados) return { ok: false, erro: 'Preencha os campos para ver o custo calculado.' };
    return { ok: true, v: custoUnitarioMaterial(m) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}
