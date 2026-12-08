import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, Boxes, MinusCircle, PlusCircle, SlidersHorizontal } from 'lucide-react';
import { api, qs } from '../lib/api';
import { MOVEMENT_TYPES, type Paginated, type Product, type StockMovement } from '../lib/types';
import { allowsDecimals, formatQty, qtyProblem, STOCK_UNITS } from '../lib/stockUnits';
import { Badge, ErrorBox, Field, Input, Modal, NumInput, Select, fieldError } from './ui';
import { PanelTitle } from './kit';

type Mode = 'add' | 'remove' | 'adjust';
const TITLES: Record<Mode, string> = { add: 'Adicionar estoque', remove: 'Retirar estoque', adjust: 'Ajustar saldo' };

/** Movimenta o estoque de um produto (entrada, saída/perda ou ajuste) com justificativa. */
function StockEditModal({ product, mode, onClose }: { product: Product; mode: Mode; onClose: () => void }) {
  const qc = useQueryClient();
  const unit = product.stock_unit || 'UN';
  const [qty, setQty] = useState(mode === 'adjust' ? String(Number(product.stock_qty)) : '');
  const [kind, setKind] = useState<'saida' | 'perda'>('saida');
  const [notes, setNotes] = useState('');
  const type = mode === 'add' ? 'entrada' : mode === 'remove' ? kind : 'ajuste';
  const problem = qtyProblem(unit, qty);
  const needsNotes = type !== 'entrada';
  const save = useMutation({
    mutationFn: () => api.post('/stock/movements', { item_type: 'produto', item_id: product.id, type, quantity: qty, notes: notes.trim() || null }),
    onSuccess: () => {
      ['product', 'products', 'stock', 'movements', 'dashboard', 'price-table'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
  });
  const canSave = !!qty && !problem && (!needsNotes || notes.trim().length > 0) && !save.isPending;
  const submit = () => canSave && save.mutate();
  return (
    <Modal open onClose={onClose} title={TITLES[mode]}>
      <div className="space-y-3" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); submit(); } }}>
        <p className="text-sm text-muted">{product.name} · saldo atual <b className="text-ink">{formatQty(product.stock_qty, unit)}</b></p>
        <div className="grid gap-3 sm:grid-cols-2">
          {mode === 'remove' && (
            <Field label="Motivo">
              <Select value={kind} onChange={(e) => setKind(e.target.value as 'saida' | 'perda')}>
                <option value="saida">Saída (venda, uso, brinde)</option><option value="perda">Perda (quebra, defeito, extravio)</option>
              </Select>
            </Field>
          )}
          <Field label={mode === 'adjust' ? 'Saldo correto' : 'Quantidade'} error={problem ?? fieldError(save.error, 'quantity')}
            hint={allowsDecimals(unit) ? `Aceita decimais, ex.: 12,5 ${unit}` : `Só números inteiros (${STOCK_UNITS[unit] ?? unit})`}>
            <NumInput value={qty} onChange={setQty} suffix={unit} autoFocus required />
          </Field>
        </div>
        <Field label={needsNotes ? 'Justificativa *' : 'Justificativa (opcional)'} error={fieldError(save.error, 'notes')}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000}
            placeholder={mode === 'add' ? 'Ex.: compra do fornecedor' : mode === 'adjust' ? 'Ex.: contagem do inventário de dezembro' : 'Ex.: peça com defeito'} />
        </Field>
        {mode === 'adjust' && qty && !problem && (
          <p className="text-xs text-muted">O sistema grava a diferença entre o saldo atual e o saldo correto no histórico.</p>
        )}
        {save.error && !fieldError(save.error, 'quantity') && !fieldError(save.error, 'notes') && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={!canSave} onClick={submit}>Registrar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Saldo, botões de adicionar/retirar/ajustar e últimas movimentações do produto. */
export function ProductStockPanel({ product, unitChanged }: { product: Product; unitChanged: boolean }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const unit = product.stock_unit || 'UN';
  const hist = useQuery({
    queryKey: ['movements', 'produto', product.id],
    queryFn: () => api.get<Paginated<StockMovement>>(`/stock/movements${qs({ item_type: 'produto', item_id: product.id, per_page: 8 })}`),
  });
  const low = Number(product.stock_min) > 0 && Number(product.stock_qty) <= Number(product.stock_min);
  return (
    <section className="card p-4 sm:p-5">
      <PanelTitle icon={<Boxes size={30} strokeWidth={1.5} />} size="lg">Estoque</PanelTitle>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm text-muted">Quantidade atual</div>
          <div className="text-3xl font-bold tabular-nums">{formatQty(product.stock_qty, unit)}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            {Number(product.stock_qty) <= 0 ? <Badge tone="bad">zerado</Badge> : low && <Badge tone="warn">abaixo do mínimo</Badge>}
            <span>{STOCK_UNITS[unit] ?? unit}{Number(product.stock_min) > 0 && <> · mínimo {formatQty(product.stock_min, unit)}</>}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-outline" onClick={() => setMode('add')} disabled={unitChanged}><PlusCircle size={16} /> Adicionar</button>
          <button type="button" className="btn-outline" onClick={() => setMode('remove')} disabled={unitChanged || Number(product.stock_qty) <= 0}><MinusCircle size={16} /> Retirar</button>
          <button type="button" className="btn-outline" onClick={() => setMode('adjust')} disabled={unitChanged}><SlidersHorizontal size={16} /> Ajustar</button>
        </div>
      </div>
      {unitChanged && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Você trocou a unidade de medida. Salve o produto antes de movimentar o estoque.</p>}

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-medium">Últimas movimentações</span>
          <Link to="/estoque" className="text-xs text-gold-700 hover:underline">Ver tudo em Estoque</Link>
        </div>
        {hist.isLoading ? <p className="text-sm text-muted">Carregando…</p> : !hist.data?.data.length ? <p className="text-sm text-muted">Nenhuma movimentação ainda.</p> : (
          <div className="overflow-x-auto"><table className="table min-w-[640px]">
            <thead><tr><th>Data e hora</th><th>Tipo</th><th className="num">Quantidade</th><th className="num">Saldo após</th><th>Usuário</th><th>Justificativa</th></tr></thead>
            <tbody>{hist.data.data.map((mv) => {
              const q = Number(mv.quantity);
              return (
                <tr key={mv.id}>
                  <td className="whitespace-nowrap text-muted">{new Date(mv.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td><Badge tone={mv.type === 'perda' ? 'bad' : mv.type === 'entrada' ? 'good' : 'neutral'}>{MOVEMENT_TYPES[mv.type]}</Badge></td>
                  <td className={`num whitespace-nowrap ${q < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {q < 0 ? <ArrowDownCircle size={14} className="mr-1 inline" /> : <ArrowUpCircle size={14} className="mr-1 inline" />}{q > 0 ? '+' : ''}{formatQty(mv.quantity, mv.unit ?? unit)}
                  </td>
                  <td className="num whitespace-nowrap">{formatQty(mv.balance_after, mv.unit ?? unit)}</td>
                  <td className="text-xs">{mv.responsible ?? '—'}</td>
                  <td className="text-xs text-muted">{mv.notes}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </div>
      {mode && createPortal(<StockEditModal product={product} mode={mode} onClose={() => setMode(null)} />, document.body)}
    </section>
  );
}
