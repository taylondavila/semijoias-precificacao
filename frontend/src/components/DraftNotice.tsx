import { CloudCheck, History, X } from 'lucide-react';
import { draftTime } from '../lib/draft';

/**
 * Aviso do salvamento automático: mostra quando um rascunho foi recuperado (com opção de descartar)
 * ou, discretamente, a hora do último salvamento automático.
 */
export function DraftNotice({ restoredAt, savedAt, onDiscard, note, restoredText, discardLabel = 'Descartar rascunho', className = '' }: {
  restoredAt: number | null; savedAt: number | null; onDiscard: () => void; note?: string; restoredText?: string; discardLabel?: string; className?: string;
}) {
  if (restoredAt) {
    return (
      <div role="status" className={`no-print flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-ink ${className}`}>
        <History size={18} className="shrink-0 text-[#c98a3b]" />
        <span className="min-w-0 flex-1">
          {restoredText ?? 'Recuperamos o que você estava preenchendo. Ainda não foi salvo no sistema.'} <span className="text-muted">(rascunho de {draftTime(restoredAt)})</span>
          {note && <span className="text-muted"> {note}</span>}
        </span>
        <button type="button" onClick={onDiscard} className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-bad hover:bg-red-50">
          <X size={15} /> {discardLabel}
        </button>
      </div>
    );
  }
  if (!savedAt) return null;
  return (
    <p className={`no-print flex items-center gap-1.5 text-xs text-muted ${className}`} role="status">
      <CloudCheck size={14} className="text-good" /> Rascunho salvo automaticamente às {draftTime(savedAt)}
    </p>
  );
}
