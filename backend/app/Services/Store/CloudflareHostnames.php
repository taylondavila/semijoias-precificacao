<?php

namespace App\Services\Store;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/**
 * Domínios próprios das lojas pela Cloudflare for SaaS (Custom Hostnames).
 * A Cloudflare emite o HTTPS de cada domínio sozinha; o Easypanel fica com um domínio só.
 * Configuração (variáveis de ambiente): CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID e STORE_CNAME_TARGET.
 */
class CloudflareHostnames
{
    public static function enabled(): bool
    {
        return filled(config('store.cloudflare.token')) && filled(config('store.cloudflare.zone_id')) && filled(config('store.cloudflare.cname_target'));
    }

    /** Endereço para onde o CNAME das clientes aponta (ex.: lojas.seudominio.com.br). */
    public static function target(): ?string
    {
        return config('store.cloudflare.cname_target') ?: null;
    }

    private function api(): PendingRequest
    {
        return Http::baseUrl('https://api.cloudflare.com/client/v4/zones/'.config('store.cloudflare.zone_id'))
            ->withToken((string) config('store.cloudflare.token'))->acceptJson()->timeout(15)->connectTimeout(8);
    }

    /** Cadastra o domínio (ou devolve o que já existe). Devolve os dados do domínio na Cloudflare. */
    public function create(string $host): array
    {
        if ($found = $this->find($host)) {
            return $found;
        }
        $r = $this->api()->post('/custom_hostnames', [
            'hostname' => $host,
            'ssl' => ['method' => 'http', 'type' => 'dv', 'settings' => ['min_tls_version' => '1.2']],
        ]);

        return $this->result($r);
    }

    public function find(string $host): ?array
    {
        $r = $this->api()->get('/custom_hostnames', ['hostname' => $host]);

        return $this->result($r, true)[0] ?? null;
    }

    public function get(string $id): ?array
    {
        $r = $this->api()->get('/custom_hostnames/'.rawurlencode($id));
        if ($r->status() === 404) {
            return null;
        }

        return $this->result($r);
    }

    public function delete(string $id): void
    {
        $r = $this->api()->delete('/custom_hostnames/'.rawurlencode($id));
        if ($r->status() !== 404) {
            $this->result($r);
        }
    }

    /**
     * Situação em português. null = domínio e HTTPS ativos.
     */
    public static function problem(array $h): ?string
    {
        $ssl = $h['ssl']['status'] ?? null;
        if (($h['status'] ?? null) === 'active' && $ssl === 'active') {
            return null;
        }
        $errors = array_filter([...($h['verification_errors'] ?? []), ...array_column($h['ssl']['validation_errors'] ?? [], 'message')]);
        $why = $errors ? ' Detalhe da Cloudflare: '.implode(' ', array_map(fn ($e) => is_string($e) ? $e : json_encode($e), $errors)) : '';

        return 'O domínio ainda não está ativo na Cloudflare (domínio: '.($h['status'] ?? '?').', HTTPS: '.($ssl ?? '?').'). '
            .'Confira o registro CNAME do passo 1. Depois de criado, a ativação costuma levar de alguns minutos a algumas horas.'.$why;
    }

    private function result(\Illuminate\Http\Client\Response $r, bool $list = false): array
    {
        if (! $r->successful() || ! $r->json('success')) {
            $msg = collect($r->json('errors') ?? [])->pluck('message')->filter()->implode(' ');
            throw new \RuntimeException('A Cloudflare recusou o pedido'.($msg ? ': '.$msg : ' (HTTP '.$r->status().')').'.');
        }

        return (array) $r->json('result');
    }
}
