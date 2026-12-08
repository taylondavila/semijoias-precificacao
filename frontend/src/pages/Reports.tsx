import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Download } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useCategories } from '../lib/hooks';
import type { Product } from '../lib/types';
import { formatBRL, formatNum, formatPct } from '../lib/pricing';
import { Badge, Card, Empty, Field, Input, PageHeader, Select, Spinner, Stat } from '../components/ui';

const REPORTS: Record<string, string> = {
  custo: 'Custo por produto', preco: 'Preço de venda', lucro: 'Lucro potencial', materiais: 'Materiais utilizados',
  estoque: 'Estoque', rentaveis: 'Produtos mais rentáveis', margem_baixa: 'Margem abaixo do esperado', historico: 'Histórico de custo e preço',
};

type Col = { key: string; label: string; fmt?: 'brl' | 'pct' | 'num' | 'date' };
const fmt = (v: unknown, f?: Col['fmt']) =>
  v === null || v === undefined || v === '' ? '—' : f === 'brl' ? formatBRL(v as string) : f === 'pct' ? formatPct(v as string) : f === 'num' ? formatNum(v as string, 4) : f === 'date' ? new Date(v as string).toLocaleString('pt-BR') : String(v);

function Table({ cols, rows }: { cols: Col[]; rows: Record<string, unknown>[] }) {
  if (!rows.length) return <Empty>Nenhum dado para os filtros escolhidos.</Empty>;
  return (
    <div className="overflow-x-auto"><table className="table">
      <thead><tr>{cols.map((c) => <th key={c.key} className={c.fmt && c.fmt !== 'date' ? 'num' : ''}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} className={c.fmt && c.fmt !== 'date' ? 'num' : ''}>{fmt(r[c.key], c.fmt)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

function toCsv(cols: Col[], rows: Record<string, unknown>[], name: string) {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const val = (v: unknown, f?: Col['fmt']) => (v === null || v === undefined ? '' : f && f !== 'date' ? Number(v).toFixed(2).replace('.', ',') : String(v));
  const csv = '﻿' + [cols.map((c) => c.label).join(';'), ...rows.map((r) => cols.map((c) => esc(val(r[c.key], c.fmt))).join(';'))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` }).click();
  URL.revokeObjectURL(url);
}

const productCols: Record<string, Col[]> = {
  base: [{ key: 'name', label: 'Produto' }, { key: 'sku', label: 'SKU' }, { key: 'category', label: 'Categoria' }],
  custo: [{ key: 'material_cost', label: 'Materiais', fmt: 'brl' }, { key: 'unit_cost', label: 'Custo unitário', fmt: 'brl' }, { key: 'sale_price', label: 'Preço', fmt: 'brl' }],
  preco: [{ key: 'unit_cost', label: 'Custo', fmt: 'brl' }, { key: 'sale_price', label: 'Preço de venda', fmt: 'brl' }, { key: 'real_margin', label: 'Margem', fmt: 'pct' }],
  lucro: [{ key: 'unit_profit', label: 'Lucro/un', fmt: 'brl' }, { key: 'stock_qty', label: 'Estoque', fmt: 'num' }, { key: 'unit', label: 'Un.' }, { key: 'potential_profit', label: 'Lucro potencial', fmt: 'brl' }],
  rentaveis: [{ key: 'sale_price', label: 'Preço', fmt: 'brl' }, { key: 'unit_profit', label: 'Lucro/un', fmt: 'brl' }, { key: 'real_margin', label: 'Margem', fmt: 'pct' }],
  margem_baixa: [{ key: 'unit_cost', label: 'Custo', fmt: 'brl' }, { key: 'sale_price', label: 'Preço', fmt: 'brl' }, { key: 'real_margin', label: 'Margem', fmt: 'pct' }],
};

export default function Reports() {
  const { data: cats } = useCategories();
  const { data: products } = useQuery({ queryKey: ['products'], queryFn: () => api.get<Product[]>('/products') });
  const [type, setType] = useState('custo');
  const [f, setF] = useState({ from: '', to: '', category_id: '', product_id: '' });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, isLoading } = useQuery<any>({ queryKey: ['report', type, f], queryFn: () => api.get(`/reports/${type}${qs(f)}`) });

  let sections: { title?: string; cols: Col[]; rows: Record<string, unknown>[] }[] = [];
  if (data) {
    if (productCols[type]) sections = [{ cols: [...productCols.base, ...productCols[type]], rows: data.rows }];
    if (type === 'materiais') sections = [
      { title: 'Consumo em produções no período', cols: [{ key: 'name', label: 'Material' }, { key: 'sku', label: 'SKU' }, { key: 'quantity', label: 'Quantidade', fmt: 'num' }, { key: 'unit', label: 'Un.' }, { key: 'cost', label: 'Custo', fmt: 'brl' }], rows: data.rows },
      { title: 'Materiais presentes nas composições', cols: [{ key: 'name', label: 'Material' }, { key: 'sku', label: 'SKU' }, { key: 'products', label: 'Nº de produtos' }], rows: data.in_compositions },
    ];
    if (type === 'estoque') sections = [
      { title: 'Materiais', cols: [{ key: 'name', label: 'Material' }, { key: 'sku', label: 'SKU' }, { key: 'stock_qty', label: 'Saldo', fmt: 'num' }, { key: 'unit', label: 'Un.' }, { key: 'average_cost', label: 'Custo médio', fmt: 'brl' }, { key: 'value', label: 'Valor', fmt: 'brl' }], rows: data.materials },
      { title: 'Produtos', cols: [{ key: 'name', label: 'Produto' }, { key: 'sku', label: 'SKU' }, { key: 'stock_qty', label: 'Saldo', fmt: 'num' }, { key: 'unit', label: 'Un.' }, { key: 'cost_value', label: 'Valor de custo', fmt: 'brl' }, { key: 'sale_value', label: 'Valor de venda', fmt: 'brl' }], rows: data.products },
    ];
    if (type === 'historico') sections = [{ cols: [{ key: 'created_at', label: 'Data', fmt: 'date' }, { key: 'item', label: 'Item' }, { key: 'item_kind', label: 'Tipo' }, { key: 'reason', label: 'Motivo' }, { key: 'old_cost', label: 'Custo ant.', fmt: 'brl' }, { key: 'new_cost', label: 'Custo novo', fmt: 'brl' }, { key: 'old_price', label: 'Preço ant.', fmt: 'brl' }, { key: 'new_price', label: 'Preço novo', fmt: 'brl' }], rows: data.rows }];
  }

  return (
    <>
      <PageHeader title="Relatórios" subtitle={REPORTS[type]}
        actions={<>
          <button className="btn-outline" disabled={!sections.length} onClick={() => sections.forEach((s, i) => toCsv(s.cols, s.rows, `relatorio-${type}${i ? `-${i + 1}` : ''}`))}><Download size={16} /> CSV</button>
          <button className="btn-outline" onClick={() => window.print()}><Printer size={16} /> Imprimir</button>
        </>} />
      <Card className="no-print mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Relatório" className="lg:col-span-1">
            <Select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(REPORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <Field label="De"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
          <Field label="Até"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          <Field label="Categoria">
            <Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">Todas</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Produto">
            <Select value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}><option value="">Todos</option>{products?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted">O período filtra produtos alterados, produções e movimentações dentro das datas.</p>
      </Card>

      {isLoading || !data ? <Spinner /> : (<>
        {data.totals && (
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {data.totals.count !== undefined && <Stat label="Produtos" value={data.totals.count} />}
            {data.totals.unit_cost !== undefined && <Stat label="Soma dos custos unitários" value={formatBRL(data.totals.unit_cost)} />}
            {data.totals.potential_profit !== undefined && <Stat label="Lucro potencial do estoque" value={formatBRL(data.totals.potential_profit)} tone="good" />}
            {data.totals.cost !== undefined && <Stat label="Custo consumido" value={formatBRL(data.totals.cost)} />}
            {data.totals.materials_value !== undefined && <Stat label="Valor em materiais" value={formatBRL(data.totals.materials_value)} />}
            {data.totals.products_cost !== undefined && <Stat label="Produtos (custo)" value={formatBRL(data.totals.products_cost)} />}
            {data.totals.products_sale !== undefined && <Stat label="Produtos (venda)" value={formatBRL(data.totals.products_sale)} tone="gold" />}
            {type === 'margem_baixa' && <Stat label="Margem esperada" value={formatPct(data.expected_margin)} hint="Altere em Configurações" />}
          </div>
        )}
        {type === 'estoque' && data.movements_by_type && Object.keys(data.movements_by_type).length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">{Object.entries(data.movements_by_type).map(([k, v]) => <Badge key={k}>{k}: {String(v)} mov.</Badge>)}</div>
        )}
        <div className="space-y-4">
          {sections.map((s, i) => <Card key={i} title={s.title}><Table cols={s.cols} rows={s.rows} /></Card>)}
        </div>
      </>)}
    </>
  );
}
