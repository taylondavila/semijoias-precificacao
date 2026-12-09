<?php

namespace App\Http\Middleware;

use App\Services\StoreContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Domínios próprios chegam pela Cloudflare (Cloudflare for SaaS): o Worker repassa a visita para o
 * endereço do Easypanel e conta, em cabeçalhos assinados com STORE_PROXY_SECRET, qual domínio a cliente
 * abriu e o IP dela. Aqui a requisição volta a ter esse domínio, para a loja certa ser escolhida.
 * Sem a chave certa, os cabeçalhos são ignorados (ninguém consegue se passar por outra loja).
 */
class StoreDomainProxy
{
    public function handle(Request $request, Closure $next): Response
    {
        $domain = $request->headers->get('X-Loja-Dominio');
        $secret = (string) config('store.proxy_secret');
        $key = (string) $request->headers->get('X-Loja-Chave');
        $request->headers->remove('X-Loja-Chave');
        $request->headers->remove('X-Loja-Dominio');
        $ip = $request->headers->get('X-Loja-Ip');
        $request->headers->remove('X-Loja-Ip');

        if ($domain && $secret !== '' && hash_equals($secret, $key) && ($host = StoreContext::normalizeHost($domain))) {
            foreach (['Host', 'X-Forwarded-Host'] as $h) {
                $request->headers->set($h, $host);
            }
            $request->server->set('HTTP_HOST', $host);
            $request->headers->set('X-Forwarded-Proto', 'https');
            $request->headers->set('X-Forwarded-Port', '443');
            if ($ip && filter_var($ip, FILTER_VALIDATE_IP)) {
                $request->headers->set('X-Forwarded-For', $ip);
            }
        }

        return $next($request);
    }
}
