import { describe, it, expect } from 'vitest';
import { custoPorMetro, custoPorPacote, custoUnitarioMaterial, custoMontagem, calcularPreco, PricingError, parseBR, formatBRL, custoMedio } from './pricing';

describe('custos de materiais', () => {
  it('por metro: R$18,00/m × 45 cm = R$8,10', () => {
    expect(custoPorMetro(18, 45).toFixed(2)).toBe('8.10');
  });
  it('por pacote: R$9,00 / 5 = R$1,80', () => {
    expect(custoPorPacote(9, 5).toFixed(2)).toBe('1.80');
  });
  it('pacote com 0 peças gera erro e não divide por zero', () => {
    expect(() => custoPorPacote(9, 0)).toThrow(PricingError);
  });
  it('por unidade usa custo informado ou custo/quantidade', () => {
    expect(custoUnitarioMaterial({ tipo_calculo: 'unidade', custo_unitario: '2.5' }).toFixed(2)).toBe('2.50');
    expect(custoUnitarioMaterial({ tipo_calculo: 'unidade', custo_compra: 10, quantidade_adquirida: 4 }).toFixed(2)).toBe('2.50');
  });
  it('personalizado: custo / quantidade', () => {
    expect(custoUnitarioMaterial({ tipo_calculo: 'personalizado', custo_compra: 30, quantidade_adquirida: 12 }).toFixed(2)).toBe('2.50');
    expect(() => custoUnitarioMaterial({ tipo_calculo: 'personalizado', custo_compra: 30, quantidade_adquirida: 0 })).toThrow();
  });
  it('custo médio ponderado', () => {
    expect(custoMedio(10, 2, 10, 4).toFixed(2)).toBe('3.00');
    expect(custoMedio(0, 0, 5, 1.8).toFixed(2)).toBe('1.80');
  });
});

describe('montagem', () => {
  it('Colar Dourado com Pingente = R$13,90', () => {
    const total = custoMontagem([
      { quantidade: 45, custo_unitario: custoUnitarioMaterial({ tipo_calculo: 'metro', custo_metro: 18 }) },
      { quantidade: 1, custo_unitario: 2.5 },
      { quantidade: 1, custo_unitario: 1.8 },
      { quantidade: 1, custo_unitario: 1.5 },
    ]);
    expect(total.toFixed(2)).toBe('13.90');
  });
});

describe('precificação', () => {
  it('markup 100% sobre R$20 = R$40', () => {
    const r = calcularPreco({ custo: 20, metodo: 'markup', taxa: 100 });
    expect(r.precoUnitario.toFixed(2)).toBe('40.00');
    expect(r.margemReal!.toFixed(0)).toBe('50');
    expect(r.markupReal!.toFixed(0)).toBe('100');
  });
  it('margem 50% sobre R$20 = R$40', () => {
    const r = calcularPreco({ custo: 20, metodo: 'margem', taxa: 50 });
    expect(r.precoUnitario.toFixed(2)).toBe('40.00');
    expect(r.lucroUnitario.toFixed(2)).toBe('20.00');
  });
  it('despesas % sobre venda entram no divisor (margem real preservada)', () => {
    // custo 20, margem 30%, cartão 5% + marketplace 15% => 20/(1-0.5) = 40
    const r = calcularPreco({ custo: 20, metodo: 'margem', taxa: 30, despesas: [{ modo: 'percentual_venda', valor: 5 }, { modo: 'percentual_venda', valor: 15 }] });
    expect(r.precoUnitario.toFixed(2)).toBe('40.00');
    expect(r.despesasPctValor.toFixed(2)).toBe('8.00');
    expect(r.lucroUnitario.toFixed(2)).toBe('12.00');
    expect(r.margemReal!.toFixed(0)).toBe('30');
  });
  it('markup com despesas % mantém lucro = markup × custo', () => {
    const r = calcularPreco({ custo: 20, metodo: 'markup', taxa: 100, despesas: [{ modo: 'percentual_venda', valor: 20 }] });
    expect(r.precoUnitario.toFixed(2)).toBe('50.00');
    expect(r.lucroUnitario.toFixed(2)).toBe('20.00');
  });
  it('despesas fixas somam ao custo', () => {
    const r = calcularPreco({ custo: 13.9, custoAdicional: 1, metodo: 'markup', taxa: 100, despesas: [{ modo: 'fixo', valor: 1.5 }] });
    expect(r.custoUnitario.toFixed(2)).toBe('16.40');
    expect(r.precoUnitario.toFixed(2)).toBe('32.80');
  });
  it('quantidade produzida multiplica totais', () => {
    const r = calcularPreco({ custo: 20, metodo: 'margem', taxa: 50, quantidade: 10 });
    expect(r.custoTotal.toFixed(2)).toBe('200.00');
    expect(r.precoTotal.toFixed(2)).toBe('400.00');
    expect(r.lucroTotal.toFixed(2)).toBe('200.00');
  });
  it('bloqueia margem ≥ 100% com custo positivo', () => {
    expect(() => calcularPreco({ custo: 20, metodo: 'margem', taxa: 100 })).toThrow(PricingError);
    expect(() => calcularPreco({ custo: 20, metodo: 'margem', taxa: 80, despesas: [{ modo: 'percentual_venda', valor: 20 }] })).toThrow(PricingError);
  });
  it('bloqueia despesas % ≥ 100% no markup', () => {
    expect(() => calcularPreco({ custo: 20, metodo: 'markup', taxa: 50, despesas: [{ modo: 'percentual_venda', valor: 100 }] })).toThrow(PricingError);
  });
  it('quantidade zero é rejeitada', () => {
    expect(() => calcularPreco({ custo: 20, metodo: 'markup', taxa: 50, quantidade: 0 })).toThrow(PricingError);
  });
  it('preço manual prevalece e recalcula métricas', () => {
    const r = calcularPreco({ custo: 20, metodo: 'markup', taxa: 100, precoManual: 35 });
    expect(r.precoUnitario.toFixed(2)).toBe('35.00');
    expect(r.lucroUnitario.toFixed(2)).toBe('15.00');
    expect(r.precoManual).toBe(true);
  });
  it('custo zero não gera divisão por zero', () => {
    const r = calcularPreco({ custo: 0, metodo: 'markup', taxa: 100 });
    expect(r.precoUnitario.toFixed(2)).toBe('0.00');
    expect(r.margemReal).toBeNull();
    expect(r.markupReal).toBeNull();
  });
  it('arredonda para 2 casas sem erro de ponto flutuante', () => {
    const r = calcularPreco({ custo: '0.1', custoAdicional: '0.2', metodo: 'markup', taxa: 0 });
    expect(r.precoUnitario.toFixed(2)).toBe('0.30');
    const r2 = calcularPreco({ custo: 10, metodo: 'margem', taxa: 35 });
    expect(r2.precoUnitario.toFixed(2)).toBe('15.38');
  });
});

describe('formatação', () => {
  it('parseBR aceita vírgula e milhar', () => {
    expect(parseBR('1.234,56')!.toFixed(2)).toBe('1234.56');
    expect(parseBR('18,5')!.toFixed(2)).toBe('18.50');
    expect(parseBR('abc')).toBeNull();
  });
  it('formatBRL', () => {
    expect(formatBRL(8.1).replace(/\s/g, ' ')).toBe('R$ 8,10');
  });
});
