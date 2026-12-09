/**
 * Worker da Cloudflare para os domínios próprios das lojas (Cloudflare for SaaS).
 * Recebe a visita em www.lojadela.com.br e repassa para o app no Easypanel, avisando
 * qual domínio a cliente abriu e o IP dela. O app confere a chave (STORE_PROXY_SECRET).
 *
 * Variáveis do Worker (Settings › Variables):
 *   ORIGIN_HOST   endereço do app no Easypanel, ex.: semijoias-app.1l7ic4.easypanel.host
 *   PROXY_SECRET  (Secret) o mesmo valor de STORE_PROXY_SECRET no Easypanel
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname;
    url.protocol = 'https:';
    url.hostname = env.ORIGIN_HOST;
    url.port = '';

    const headers = new Headers(request.headers);
    headers.set('X-Loja-Dominio', host);
    headers.set('X-Loja-Chave', env.PROXY_SECRET);
    headers.set('X-Loja-Ip', request.headers.get('CF-Connecting-IP') || '');

    return fetch(url.toString(), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    });
  },
};
