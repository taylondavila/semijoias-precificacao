import { formatBRL, formatPct, type PrecoResultado } from '../lib/pricing';

export function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'good' | 'bad' | 'gold' }) {
  const t = tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-red-700' : tone === 'gold' ? 'text-gold-700' : '';
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? 'font-semibold' : ''}`}>
      <span className="text-sm text-muted">{label}</span>
      <span className={`tabular-nums ${strong ? 'font-serif text-xl' : 'text-sm'} ${t}`}>{value}</span>
    </div>
  );
}

export default function PriceSummary({ r, showTotals = false }: { r: PrecoResultado; showTotals?: boolean }) {
  return (
    <div className="divide-y divide-sand-50">
      <div className="pb-2">
        <Row label="Custo dos materiais" value={formatBRL(r.custoMateriais)} />
        {!r.despesasFixas.isZero() && <Row label="Despesas fixas por unidade" value={formatBRL(r.despesasFixas)} />}
        <Row label="Custo unitário" value={formatBRL(r.custoUnitario)} strong />
        {showTotals && <Row label={`Custo total da produção (${r.quantidade.toString()} un)`} value={formatBRL(r.custoTotal)} />}
      </div>
      <div className="py-2">
        <Row label={r.precoManual ? 'Preço de venda (manual)' : 'Preço de venda unitário'} value={formatBRL(r.precoUnitario)} strong tone="gold" />
        {r.precoManual && r.precoCalculado && <Row label="Preço sugerido pela fórmula" value={formatBRL(r.precoCalculado.toDecimalPlaces(2))} />}
        {showTotals && <Row label="Preço de venda total" value={formatBRL(r.precoTotal)} />}
        {!r.despesasPctPercentual.isZero() && <Row label={`Despesas sobre a venda (${formatPct(r.despesasPctPercentual, 2)})`} value={`− ${formatBRL(r.despesasPctValor)}`} />}
      </div>
      <div className="pt-2">
        <Row label="Lucro por unidade" value={formatBRL(r.lucroUnitario)} strong tone={r.lucroUnitario.isNegative() ? 'bad' : 'good'} />
        {showTotals && <Row label="Lucro total" value={formatBRL(r.lucroTotal)} tone={r.lucroTotal.isNegative() ? 'bad' : 'good'} />}
        <Row label="Margem de lucro real (sobre a venda)" value={formatPct(r.margemReal)} />
        <Row label="Markup real (sobre o custo)" value={formatPct(r.markupReal)} />
      </div>
    </div>
  );
}
