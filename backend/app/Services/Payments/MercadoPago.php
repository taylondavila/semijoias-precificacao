<?php

namespace App\Services\Payments;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Cliente mínimo da API do Mercado Pago. Só fala com o servidor deles; nunca recebe dados de cartão. */
class MercadoPago
{
    public function configured(): bool
    {
        return filled(config('services.mercadopago.access_token'));
    }

    private function http(): PendingRequest
    {
        if (! $this->configured()) {
            throw new RuntimeException('Mercado Pago não configurado.');
        }

        return Http::baseUrl(rtrim(config('services.mercadopago.base_url'), '/'))
            ->withToken(config('services.mercadopago.access_token'))
            ->acceptJson()->asJson()->timeout(20)->retry(2, 300, throw: false);
    }

    public function createPayment(array $body, string $idempotencyKey): array
    {
        $r = $this->http()->withHeaders(['X-Idempotency-Key' => $idempotencyKey])->post('/v1/payments', $body);
        if ($r->failed()) {
            throw new MercadoPagoException($this->error($r->json()), $r->status());
        }

        return $r->json();
    }

    public function createPreference(array $body): array
    {
        $r = $this->http()->post('/checkout/preferences', $body);
        if ($r->failed()) {
            throw new MercadoPagoException($this->error($r->json()), $r->status());
        }

        return $r->json();
    }

    public function payment(string $id): array
    {
        $r = $this->http()->get('/v1/payments/'.rawurlencode($id));
        if ($r->failed()) {
            throw new MercadoPagoException($this->error($r->json()), $r->status());
        }

        return $r->json();
    }

    /**
     * Confere a assinatura do webhook (cabeçalho x-signature).
     * Sem segredo configurado, aceita: o status é sempre lido da API, nunca do corpo.
     */
    public function validSignature(?string $header, ?string $requestId, string $dataId): bool
    {
        $secret = config('services.mercadopago.webhook_secret');
        if (! filled($secret)) {
            return true;
        }
        if (! $header) {
            return false;
        }
        $parts = [];
        foreach (explode(',', $header) as $kv) {
            [$k, $v] = array_pad(array_map('trim', explode('=', $kv, 2)), 2, null);
            $parts[$k] = $v;
        }
        if (empty($parts['ts']) || empty($parts['v1'])) {
            return false;
        }
        $id = ctype_alnum($dataId) ? strtolower($dataId) : $dataId;
        $manifest = "id:{$id};".($requestId ? "request-id:{$requestId};" : '')."ts:{$parts['ts']};";

        return hash_equals(hash_hmac('sha256', $manifest, $secret), $parts['v1']);
    }

    private function error(?array $json): string
    {
        $cause = $json['cause'][0]['description'] ?? null;

        return trim(($json['message'] ?? 'Erro no Mercado Pago').($cause ? " ({$cause})" : ''));
    }
}
