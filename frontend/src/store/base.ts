/**
 * Cada conta tem a própria loja em /loja/{slug} ou no domínio próprio (www.lojadela.com.br, na raiz).
 * Este módulo guarda qual loja está aberta (lido antes do React montar) e ajuda a montar links e chaves de armazenamento.
 */
export const RESERVED = [
  'produtos', 'produto', 'categoria', 'carrinho', 'checkout', 'conta', 'pedido', 'favoritos', 'rastreio',
  'contato', 'trocas-e-devolucoes', 'privacidade', 'termos', 'loja', 'lojas', 'api', 'assets', 'storage', 'admin', 'painel',
];

let slug = '';
let base = '';

/**
 * Loja informada pelo servidor na página: <meta name="loja" content="{slug}" data-base="">.
 * data-base vazio = loja aberta pelo domínio próprio, na raiz do site.
 */
export function storeFromPage(): { slug: string; base: string } | null {
  const m = document.querySelector('meta[name="loja"]');
  const s = m?.getAttribute('content');
  if (!m || !s) return null;
  return { slug: s, base: m.getAttribute('data-base') ?? `/loja/${s}` };
}

/** Slug da loja no endereço /loja/{slug}/..., ou null para /loja e links antigos (/loja/produtos...). */
export function slugFromPath(pathname: string): string | null {
  const m = /^\/loja\/([a-z0-9-]+)(?:\/|$)/i.exec(pathname);
  if (!m || RESERVED.includes(m[1].toLowerCase())) return null;
  return m[1].toLowerCase();
}

export const setStoreSlug = (s: string, b = `/loja/${s}`) => {
  slug = s;
  base = b;
};
export const storeSlug = () => slug;
/** Início dos endereços da loja aberta: "/loja/{slug}", ou "" no domínio próprio. */
export const storeBase = () => base;
/** Caminho completo da loja aberta (fora do roteador): /loja/{slug}{path}, ou {path} no domínio próprio. */
export const storeHref = (path = '') => `${base}${path}` || '/';
/** Chave de armazenamento separada por loja (carrinho, login da cliente...). */
export const skey = (k: string) => (slug ? `${k}:${slug}` : k);

/**
 * Links digitados no painel (banner, botões) para dentro do roteador da loja:
 * "/loja/produtos" ou "/loja/{slug}/produtos" viram "/produtos". Links https ficam como estão.
 */
export function routerLink(link: string): string {
  if (!link.startsWith('/')) return link;
  const own = `/loja/${slug}`;
  if (slug && (link === own || link.startsWith(`${own}/`) || link.startsWith(`${own}?`))) return link.slice(own.length) || '/';
  if (link === '/loja' || link.startsWith('/loja/') || link.startsWith('/loja?')) return link.slice(5) || '/';
  return link;
}
