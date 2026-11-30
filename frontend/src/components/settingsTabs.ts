import { ApiError } from '../lib/api';

/** Abas da página de Configurações. */
export type SettingsTab = 'geral' | 'precificacao' | 'cadastros' | 'loja' | 'vendas' | 'marketing' | 'integracoes';

/**
 * Descobre em qual aba está o primeiro campo com erro, para levar a pessoa até ele
 * quando ela salva de uma aba e o problema está em outra.
 */
export function tabWithError(error: unknown, which: (field: string) => SettingsTab): SettingsTab | null {
  if (!(error instanceof ApiError)) return null;
  const first = Object.keys(error.errors)[0];
  return first ? which(first) : null;
}
