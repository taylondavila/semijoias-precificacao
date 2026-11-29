import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { formatBRL, formatPct } from '../lib/pricing';
import { Card, Empty, PageHeader, Spinner, Stat } from '../components/ui';
import { CostVsPrice, SingleBar } from '../components/charts';

interface Slim { id: number; name: string; sku: string; category: string | null; unit_cost: string; sale_price: string; unit_profit: string; real_margin: string }
interface Dash {
  cards: Record<string, string | number>;
  top_margin: Slim[]; bottom_margin: Slim[]; most_profitable: Slim[];
  cost_by_category: { category: string; products: number; total_cost: string; avg_cost: string }[];
  by_type: { type: string; count: number }[];
  cost_vs_price: Slim[];
}

function MarginList({ items }: { items: Slim[] }) {
  if (!items.length) return <Empty>Nenhum produto precificado ainda.</Empty>;
  return (
    <ul className="divide-y divide-sand-50">
      {items.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-2">
          <Link to={`/produtos/${p.id}`} className="min-w-0 hover:text-gold-700">
            <div className="truncate text-sm font-medium">{p.name}</div>
            <div className="text-xs text-muted">{p.sku} · {formatBRL(p.sale_price)}</div>
          </Link>
          <div className="text-right">
            <div className="font-serif text-lg font-semibold tabular-nums">{formatPct(p.real_margin)}</div>
            <div className="text-xs text-muted tabular-nums">lucro {formatBRL(p.unit_profit)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/dashboard') });
  if (isLoading || !data) return <Spinner />;
  const c = data.cards;
  const typeLabel: Record<string, string> = { montado: 'Montados', revenda: 'Revenda' };

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Resumo financeiro e operacional da sua loja" />
      {(Number(c.low_stock) > 0 || Number(c.pricing_errors) > 0) && (
        <div className="mb-4 flex flex-wrap gap-3">
          {Number(c.low_stock) > 0 && (
            <Link to="/estoque" className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle size={16} /> {c.low_stock} item(ns) no estoque mínimo
            </Link>
          )}
          {Number(c.pricing_errors) > 0 && (
            <Link to="/precos" className="flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle size={16} /> {c.pricing_errors} produto(s) com erro de precificação
            </Link>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Produtos" value={c.products} />
        <Stat label="Materiais" value={c.materials} />
        <Stat label="Custo do estoque" value={formatBRL(c.stock_cost)} hint={`Materiais ${formatBRL(c.material_stock_cost)} · Produtos ${formatBRL(c.product_stock_cost)}`} />
        <Stat label="Valor de venda do estoque" value={formatBRL(c.stock_sale_value)} hint="Produtos prontos" tone="gold" />
        <Stat label="Lucro potencial" value={formatBRL(c.potential_profit)} hint="Já descontadas as despesas" tone="good" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Maior margem de lucro"><MarginList items={data.top_margin} /></Card>
        <Card title="Menor margem de lucro"><MarginList items={data.bottom_margin} /></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Custo dos produtos por categoria">
          {data.cost_by_category.length ? (
            <SingleBar data={data.cost_by_category.map((r) => ({ ...r, total_cost: Number(r.total_cost) }))} x="category" y="total_cost" name="Soma dos custos unitários" horizontal height={Math.max(180, data.cost_by_category.length * 34)} />
          ) : <Empty>Sem produtos.</Empty>}
        </Card>
        <Card title="Distribuição de produtos por tipo">
          {data.by_type.length ? (
            <SingleBar data={data.by_type.map((t) => ({ type: typeLabel[t.type] ?? t.type, count: t.count }))} x="type" y="count" name="Produtos" money={false} height={220} />
          ) : <Empty>Sem produtos.</Empty>}
        </Card>
        <Card title="Custo × preço de venda" className="lg:col-span-2">
          {data.cost_vs_price.length ? (
            <CostVsPrice data={data.cost_vs_price.map((p) => ({ name: p.name, unit_cost: Number(p.unit_cost), sale_price: Number(p.sale_price) }))} />
          ) : <Empty>Sem produtos.</Empty>}
        </Card>
        <Card title="Produtos mais rentáveis (lucro por unidade)" className="lg:col-span-2">
          {data.most_profitable.length ? (
            <SingleBar data={data.most_profitable.map((p) => ({ name: p.name, unit_profit: Number(p.unit_profit) }))} x="name" y="unit_profit" name="Lucro por unidade" horizontal height={Math.max(180, data.most_profitable.length * 34)} />
          ) : <Empty>Sem produtos.</Empty>}
        </Card>
      </div>
    </>
  );
}
