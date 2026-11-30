/**
 * Cada conta tem a própria loja em /loja/{slug}. Este módulo guarda qual loja está aberta
 * (lido do endereço antes do React montar) e ajuda a montar links e chaves de armazenamento.
 */
export const RESERVED = [
  'produtos', 'produto', 'categoria', 'carrinho', 'checkout', 'conta', 'pedido', 'favoritos', 'rastreio',
  'contato', 'trocas-e-devolucoes', 'privacidade', 'termos', 'loja', 'lojas', 'api', 'assets', 'storage', 'admin', 'painel',
];

let slug = '';

/** Slug da loja no endereço /loja/{slug}/..., ou null para /loja e links antigos (/loja/produtos...). */
export function slugFromPath(pathname: string): string | null {
  const m = /^\/loja\/([a-z0-9-]+)(?:\/|$)/i.exec(pathname);
  if (!m || RESERVED.includes(m[1].toLowerCase())) return null;
  return m[1].toLowerCase();
}

export const setStoreSlug = (s: string) => {
  slug = s;
};
export const storeSlug = () => slug;
/** Caminho completo da loja aberta (fora do roteador): /loja/{slug}{path}. */
export const storeHref = (path = '') => `/loja/${slug}${path}`;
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
