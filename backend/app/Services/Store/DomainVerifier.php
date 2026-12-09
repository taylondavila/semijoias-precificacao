<?php

namespace App\Services\Store;

use App\Models\Setting;
use App\Services\StoreContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * Confere se o domínio próprio de uma loja já chega até aqui: o DNS aponta para o servidor,
 * o Easypanel entrega o domínio com HTTPS e a resposta vem da loja certa.
 */
class DomainVerifier
{
    /** Devolve null quando está tudo certo, ou a explicação do que falta. */
    public function check(Setting $s): ?string
    {
        $host = (string) $s->custom_domain;
        $ips = $this->resolve($host);
        if (! $ips) {
            return "O domínio {$host} ainda não aponta para o servidor. Crie o registro DNS do passo 1 no site onde você registrou o domínio. Depois de criado, pode levar algumas horas para valer.";
        }
        foreach ($ips as $ip) {
            // Nunca faz requisições para a rede interna (proteção contra SSRF).
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return "O domínio {$host} aponta para um endereço interno ({$ip}). Ajuste o registro DNS.";
            }
        }
        $expected = $this->resolve(StoreContext::mainHost());
        $pointsHere = $expected && array_intersect($ips, $expected);

        try {
            $r = Http::timeout(8)->connectTimeout(5)->withoutRedirecting()->acceptJson()
                ->withOptions(['curl' => [CURLOPT_RESOLVE => ["{$host}:443:{$ips[0]}"]]])
                ->get("https://{$host}/api/store/domain-check");
        } catch (ConnectionException) {
            return $pointsHere
                ? "O DNS já aponta para o servidor, mas https://{$host} ainda não abre. Falta adicionar o domínio no Easypanel (com HTTPS), ou o certificado ainda está sendo emitido. Tente de novo em alguns minutos."
                : "Não foi possível abrir https://{$host}. Confira se o registro DNS aponta para o servidor (".implode(', ', $expected ?: ['—']).') e se o domínio foi adicionado no Easypanel.';
        }
        if ($r->successful() && hash_equals((string) $s->custom_domain_token, (string) $r->json('token'))) {
            return null;
        }

        return "O domínio {$host} abre, mas não chega a esta loja. Confira se o DNS aponta para o servidor (".implode(', ', $expected ?: ['—']).') e se o domínio foi adicionado no serviço certo do Easypanel.';
    }

    /**
     * Com a Cloudflare for SaaS: o domínio precisa estar ativo lá (DNS + HTTPS) e responder com a loja certa.
     */
    public function checkCloudflare(Setting $s, CloudflareHostnames $cf): ?string
    {
        $host = (string) $s->custom_domain;
        try {
            $h = $s->custom_domain_cf_id ? $cf->get($s->custom_domain_cf_id) : null;
            if (! $h) {
                $h = $cf->create($host);
                $s->update(['custom_domain_cf_id' => $h['id'] ?? null]);
            }
        } catch (\RuntimeException $e) {
            return $e->getMessage();
        }
        if ($problem = CloudflareHostnames::problem($h)) {
            return $problem;
        }
        try {
            $r = Http::timeout(10)->connectTimeout(6)->withoutRedirecting()->acceptJson()->get("https://{$host}/api/store/domain-check");
        } catch (ConnectionException) {
            return "A Cloudflare já ativou o domínio, mas https://{$host} ainda não abre. Confira se o Worker da loja está ligado na Cloudflare.";
        }
        if ($r->successful() && hash_equals((string) $s->custom_domain_token, (string) $r->json('token'))) {
            return null;
        }

        return "O domínio {$host} abre, mas não chega a esta loja. Confira o Worker da loja na Cloudflare (endereço do sistema e STORE_PROXY_SECRET).";
    }

    /** Endereços IPv4 do domínio. */
    protected function resolve(string $host): array
    {
        if ($host === '') {
            return [];
        }
        $ips = @gethostbynamel($host);

        return $ips ? array_values(array_unique($ips)) : [];
    }
}
