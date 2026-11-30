import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Rascunhos salvos automaticamente no navegador (localStorage).
 * Se a página atualizar ou fechar sem querer, o que foi preenchido é recuperado
 * na próxima vez que o formulário abrir. O rascunho é apagado ao salvar ou ao descartar.
 */
const PREFIX = 'semijoias:rascunho:v1:';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000; // rascunhos com mais de 30 dias são ignorados

export type Draft<T> = { data: T; savedAt: number };

function storage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

export function loadDraft<T>(key: string | null): Draft<T> | null {
  if (!key) return null;
  try {
    const raw = storage()?.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft<T>;
    if (!d || typeof d.savedAt !== 'number' || d.data == null) return null;
    if (Date.now() - d.savedAt > MAX_AGE) { clearDraft(key); return null; }
    return d;
  } catch { return null; }
}

export function clearDraft(key: string | null) {
  if (!key) return;
  try { storage()?.removeItem(PREFIX + key); } catch { /* sem armazenamento */ }
}

function writeDraft<T>(key: string, data: T): number | null {
  const savedAt = Date.now();
  try { storage()?.setItem(PREFIX + key, JSON.stringify({ data, savedAt })); return savedAt; } catch { return null; }
}

/**
 * Salva `value` automaticamente (com um pequeno atraso) enquanto ele for diferente de `baseline`
 * (o estado original do formulário). Se voltar a ficar igual ao original, o rascunho é removido.
 * `value` nulo (formulário ainda carregando) não salva nada.
 */
export function useAutosave<T>(key: string | null, value: T | null, baseline: T | null, delay = 500) {
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => void) | null>(null);

  useEffect(() => {
    pending.current = null;
    if (!key || value == null) return;
    const flush = () => {
      pending.current = null;
      if (baseline != null && JSON.stringify(value) === JSON.stringify(baseline)) {
        clearDraft(key);
        setSavedAt(null);
      } else {
        const t = writeDraft(key, value);
        if (t) setSavedAt(t);
      }
    };
    pending.current = flush;
    timer.current = setTimeout(flush, delay);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [key, value, baseline, delay]);

  // Garante que a última alteração seja gravada se a página for fechada/atualizada antes do atraso.
  useEffect(() => {
    const onLeave = () => pending.current?.();
    window.addEventListener('pagehide', onLeave);
    return () => { window.removeEventListener('pagehide', onLeave); onLeave(); };
  }, [key]);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    clearDraft(key);
    setSavedAt(null);
  }, [key]);

  return { savedAt, clear };
}

export const draftTime = (t: number) => {
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
