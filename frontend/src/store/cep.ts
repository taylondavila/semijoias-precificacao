import { onlyDigits } from './format';

export type CepAddress = { street: string; district: string; city: string; state: string };

/** Resultado da busca: o endereço, 'nao-encontrado' (CEP não existe) ou null (serviços fora do ar / sem internet). */
export type CepLookup = CepAddress | 'nao-encontrado' | null;

const cache = new Map<string, CepAddress | 'nao-encontrado'>();

async function getJson(url: string, ms = 5000): Promise<{ status: number; body: any } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    let body: any = null;
    try {
      body = await r.json();
    } catch {
      /* corpo vazio ou não JSON */
    }
    return { status: r.status, body };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function viaCep(d: string): Promise<CepLookup> {
  const r = await getJson(`https://viacep.com.br/ws/${d}/json/`);
  if (!r || r.status >= 500) return null;
  if (r.status === 400 || r.body?.erro) return 'nao-encontrado';
  if (!r.body?.localidade) return null;
  return { street: r.body.logradouro ?? '', district: r.body.bairro ?? '', city: r.body.localidade ?? '', state: r.body.uf ?? '' };
}

async function brasilApi(d: string): Promise<CepLookup> {
  const r = await getJson(`https://brasilapi.com.br/api/cep/v1/${d}`);
  if (!r || r.status >= 500) return null;
  if (r.status === 404 || r.status === 400) return 'nao-encontrado';
  if (!r.body?.city) return null;
  return { street: r.body.street ?? '', district: r.body.neighborhood ?? '', city: r.body.city ?? '', state: r.body.state ?? '' };
}

/**
 * Busca o endereço de um CEP no ViaCEP e, se ele falhar ou não achar, na BrasilAPI.
 * Nunca lança erro: se nada responder, devolve null e a cliente preenche à mão.
 */
export async function lookupCep(raw: string): Promise<CepLookup> {
  const d = onlyDigits(raw);
  if (d.length !== 8) return null;
  const hit = cache.get(d);
  if (hit) return hit;
  const first = await viaCep(d);
  const res = first && first !== 'nao-encontrado' ? first : ((await brasilApi(d)) ?? first);
  if (res) cache.set(d, res);
  return res;
}

export const CEP_NOT_FOUND = 'CEP não encontrado. Confira ou preencha o endereço.';
