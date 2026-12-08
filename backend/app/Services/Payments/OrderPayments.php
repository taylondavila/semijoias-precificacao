<?php

namespace App\Services\Payments;

use App\Models\Order;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\Store\OrderStatus;
use App\Support\Pricing;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Pagamento online dos pedidos da loja:
 * - Pix: QR Code gerado na hora e mostrado na página do pedido
 * - Boleto: link do boleto e linha digitável
 * - Cartão: ambiente seguro do Mercado Pago (Checkout Pro), sem dados de cartão na loja
 * A confirmação vem do webhook (ou da volta da cliente), sempre consultando a API.
 */
class OrderPayments
{
    public function __construct(private MercadoPago $mp, private OrderStatus $status) {}

    public function enabled(): bool
    {
        return $this->mp->configured();
    }

    /** Cria (ou recria) a cobrança. Falha não derruba o pedido: a cliente pode tentar de novo. */
    public function start(Order $order): Order
    {
        if (! $this->enabled() || $order->status !== 'aguardando_pagamento') {
            return $order;
        }
        $order->increment('payment_attempts');
        try {
            if ($order->payment_method === 'boleto' && $order->expires_at && $order->expires_at->lt(now()->addDays(4))) {
                $order->expires_at = now()->addDays(4); // reserva cobre o vencimento do boleto
            }
            $data = match ($order->payment_method) {
                'pix' => $this->pix($order),
                'boleto' => $this->boleto($order),
                default => $this->card($order),
            };
            $order->forceFill(['payment_provider' => 'mercadopago', ...$data])->save();
        } catch (Throwable $e) {
            Log::warning('Mercado Pago: falha ao criar cobrança', ['order' => $order->number, 'error' => $e->getMessage()]);
            $order->forceFill(['payment_provider' => 'mercadopago', 'payment_data' => ['error' => 'Não foi possível gerar o pagamento agora. Tente novamente em instantes.']])->save();
        }

        return $order->refresh();
    }

    private function payer(Order $o, bool $address = false): array
    {
        $names = preg_split('/\s+/', trim($o->customer_name));
        $first = array_shift($names);
        $payer = [
            'email' => $o->customer_email,
            'first_name' => $first,
            'last_name' => implode(' ', $names) ?: $first,
            'identification' => ['type' => 'CPF', 'number' => $o->customer_cpf],
        ];
        if ($address) {
            $payer['address'] = [
                'zip_code' => $o->cep, 'street_name' => $o->street, 'street_number' => $o->address_number,
                'neighborhood' => $o->district, 'city' => $o->city, 'federal_unit' => $o->state,
            ];
        }

        return $payer;
    }

    private function base(Order $o): array
    {
        return [
            'transaction_amount' => (float) $o->total,
            'description' => "Pedido {$o->number}",
            'external_reference' => $o->number,
            'notification_url' => $this->webhookUrl(),
            'statement_descriptor' => mb_substr(preg_replace('/[^A-Za-z0-9 ]/', '', config('app.name')), 0, 13) ?: null,
            'metadata' => ['order_number' => $o->number],
        ];
    }

    private function pix(Order $o): array
    {
        $exp = ($o->expires_at && $o->expires_at->isFuture() ? $o->expires_at : now()->addHours(24))->copy()->setTimezone('America/Sao_Paulo');
        $p = $this->mp->createPayment([
            ...$this->base($o),
            'payment_method_id' => 'pix',
            'payer' => $this->payer($o),
            'date_of_expiration' => $exp->format('Y-m-d\TH:i:s.vP'),
        ], "{$o->number}-pix-{$o->payment_attempts}");
        $tx = $p['point_of_interaction']['transaction_data'] ?? [];

        return [
            'payment_id' => (string) $p['id'],
            'payment_status' => $p['status'] ?? 'pending',
            'payment_status_detail' => $p['status_detail'] ?? null,
            'payment_data' => [
                'pix_qr_code' => $tx['qr_code'] ?? null,
                'pix_qr_code_base64' => $tx['qr_code_base64'] ?? null,
                'ticket_url' => $tx['ticket_url'] ?? null,
                'expires_at' => $exp->toIso8601String(),
            ],
        ];
    }

    private function boleto(Order $o): array
    {
        $p = $this->mp->createPayment([
            ...$this->base($o),
            'payment_method_id' => 'bolbradesco',
            'payer' => $this->payer($o, true),
            'date_of_expiration' => now()->addDays(3)->setTimezone('America/Sao_Paulo')->endOfDay()->format('Y-m-d\TH:i:s.vP'),
        ], "{$o->number}-boleto-{$o->payment_attempts}");

        return [
            'payment_id' => (string) $p['id'],
            'payment_status' => $p['status'] ?? 'pending',
            'payment_status_detail' => $p['status_detail'] ?? null,
            'payment_data' => [
                'boleto_url' => $p['transaction_details']['external_resource_url'] ?? null,
                'boleto_line' => $p['transaction_details']['digitable_line'] ?? ($p['barcode']['content'] ?? null),
                'expires_at' => $p['date_of_expiration'] ?? null,
            ],
        ];
    }

    private function card(Order $o): array
    {
        $back = \App\Services\StoreContext::storeUrl($o->user_id, "/pedido/{$o->number}?token={$o->access_token}", $this->publicUrl());
        $pref = $this->mp->createPreference([
            'items' => [[
                'id' => $o->number, 'title' => "Pedido {$o->number}", 'quantity' => 1,
                'unit_price' => (float) $o->total, 'currency_id' => 'BRL',
            ]],
            'payer' => ['email' => $o->customer_email, 'name' => $this->payer($o)['first_name'], 'surname' => $this->payer($o)['last_name']],
            'external_reference' => $o->number,
            'notification_url' => $this->webhookUrl(),
            'back_urls' => ['success' => $back, 'pending' => $back, 'failure' => $back],
            'auto_return' => 'approved',
            'payment_methods' => [
                'excluded_payment_types' => [['id' => 'ticket'], ['id' => 'bank_transfer'], ['id' => 'atm'], ['id' => 'debit_card']],
                'installments' => max(1, (int) $o->installments),
                'default_installments' => max(1, (int) $o->installments),
            ],
            'expires' => true,
            'expiration_date_to' => ($o->expires_at ?? now()->addDay())->copy()->setTimezone('America/Sao_Paulo')->format('Y-m-d\TH:i:s.vP'),
            'statement_descriptor' => mb_substr(preg_replace('/[^A-Za-z0-9 ]/', '', config('app.name')), 0, 13) ?: null,
        ]);

        return [
            'payment_status' => 'pending',
            'payment_data' => ['checkout_url' => $pref['init_point'] ?? null, 'preference_id' => $pref['id'] ?? null],
        ];
    }

    /**
     * Atualiza o pedido a partir do pagamento no Mercado Pago (fonte da verdade).
     * Aprovado com valor certo: pedido pago (baixa o estoque). Estornado: cancelado (devolve o estoque).
     */
    public function sync(string $paymentId, ?Order $expected = null): ?Order
    {
        $p = $this->mp->payment($paymentId);
        $ref = $p['external_reference'] ?? null;
        if (! $ref) {
            return null;
        }
        $order = Order::withoutGlobalScopes()->where('number', $ref)->first();
        if (! $order || ($expected && $expected->id !== $order->id)) {
            return null;
        }

        return DB::transaction(function () use ($order, $p) {
            $order = Order::withoutGlobalScopes()->lockForUpdate()->find($order->id);
            $status = $p['status'] ?? null;
            $amountOk = Pricing::d((string) ($p['transaction_amount'] ?? 0))->isEqualTo(Pricing::d($order->total));

            // Um pagamento aprovado vale mais que uma tentativa anterior recusada.
            if ($order->payment_id && $order->payment_id !== (string) $p['id'] && $status !== 'approved' && $order->payment_status === 'approved') {
                return $order;
            }
            $order->forceFill([
                'payment_provider' => 'mercadopago',
                'payment_id' => (string) $p['id'],
                'payment_status' => $status,
                'payment_status_detail' => $p['status_detail'] ?? null,
            ])->save();

            $owner = User::find($order->user_id);
            $prevUser = Auth::user();
            Auth::setUser($owner);
            try {
                StockMovement::actingAs('Loja virtual (Mercado Pago)', function () use (&$order, $status, $amountOk, $p) {
                    if ($status === 'approved' && ! in_array($order->status, ['pago', 'em_separacao', 'enviado', 'entregue'], true)) {
                        if (! $amountOk) {
                            $order->admin_notes = trim(($order->admin_notes ? $order->admin_notes."\n" : '')
                                ."Atenção: pagamento {$p['id']} aprovado com valor R$ {$p['transaction_amount']} diferente do total do pedido. Confira antes de enviar.");
                            $order->save();
                        } else {
                            $wasExpired = $order->status !== 'aguardando_pagamento';
                            $order = $this->status->change($order, 'pago');
                            if ($wasExpired) {
                                $order->admin_notes = trim(($order->admin_notes ? $order->admin_notes."\n" : '').'Pago depois do prazo de reserva: confira o estoque das peças.');
                                $order->save();
                            }
                        }
                    } elseif (in_array($status, ['refunded', 'charged_back'], true) && $order->status !== 'cancelado') {
                        $order = $this->status->change($order, 'cancelado', null, trim(($order->admin_notes ?? '')."\nPagamento estornado no Mercado Pago ({$status})."));
                    }
                });
            } finally {
                $prevUser ? Auth::setUser($prevUser) : Auth::forgetGuards();
            }

            return $order;
        });
    }

    public function webhookUrl(): string
    {
        return $this->publicUrl().'/api/store/webhooks/mercadopago';
    }

    private function publicUrl(): string
    {
        return rtrim((string) config('services.mercadopago.public_url'), '/');
    }
}
