import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBRL } from '../lib/pricing';

// Paleta validada (CVD/contraste) para 2 séries sobre fundo branco.
export const SERIES = { cost: '#336ea8', price: '#b07a1f' };
const axis = { stroke: '#a89e92', fontSize: 11, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid stroke="#f0e9de" vertical={false} />;
const brlShort = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString('pt-BR')}`);

function Tip({ active, payload, label, money = true }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; money?: boolean }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-sand-100 bg-white px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-ink">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-ink">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} />
          {p.name}: <span className="tabular-nums font-medium">{money ? formatBRL(p.value) : p.value.toLocaleString('pt-BR')}</span>
        </div>
      ))}
    </div>
  );
}

export function SingleBar({ data, x, y, name, money = true, horizontal = false, height = 260 }: { data: Record<string, unknown>[]; x: string; y: string; name: string; money?: boolean; horizontal?: boolean; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      {horizontal ? (
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={6}>
          <CartesianGrid stroke="#f0e9de" horizontal={false} />
          <XAxis type="number" {...axis} tickFormatter={money ? brlShort : undefined} />
          <YAxis type="category" dataKey={x} {...axis} width={120} tick={{ fill: '#2f2a24', fontSize: 11 }} />
          <Tooltip content={<Tip money={money} />} cursor={{ fill: '#f7f1e8' }} />
          <Bar dataKey={y} name={name} fill={SERIES.price} radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      ) : (
        <BarChart data={data} margin={{ left: 0, right: 8 }} barCategoryGap="25%">
          {grid}
          <XAxis dataKey={x} {...axis} interval={0} tick={{ fill: '#2f2a24', fontSize: 11 }} />
          <YAxis {...axis} tickFormatter={money ? brlShort : undefined} width={70} allowDecimals={money} />
          <Tooltip content={<Tip money={money} />} cursor={{ fill: '#f7f1e8' }} />
          <Bar dataKey={y} name={name} fill={SERIES.price} radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}

export function CostVsPrice({ data, height = 300 }: { data: { name: string; unit_cost: number; sale_price: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: 0, right: 8 }} barGap={2} barCategoryGap="22%">
        {grid}
        <XAxis dataKey="name" {...axis} interval={0} tick={{ fill: '#2f2a24', fontSize: 10 }} tickFormatter={(v: string) => (v.length > 14 ? v.slice(0, 13) + '…' : v)} />
        <YAxis {...axis} tickFormatter={brlShort} width={70} />
        <Tooltip content={<Tip />} cursor={{ fill: '#f7f1e8' }} />
        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#2f2a24' }} />
        <Bar dataKey="unit_cost" name="Custo" fill={SERIES.cost} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey="sale_price" name="Preço de venda" fill={SERIES.price} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
