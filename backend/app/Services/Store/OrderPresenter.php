<?php

namespace App\Services\Store;

use App\Models\Order;
use App\Services\StoreContext;

class OrderPresenter
{
    public function __construct(private StoreContext $store) {}

    /** Dados do pedido para a cliente (sem IP, CPF completo ou observações internas). */
    public function present(Order $o): array
    {
        $cfg = $this->store->config();

        return [
            'number' => $o->number,
            'status' => $o->status,
            'status_label' => $o->status_label,
            'created_at' => $o->created_at?->toIso8601String(),
            'expires_at' => $o->status === 'aguardando_pagamento' ? $o->expires_at?->toIso8601String() : null,
            'customer' => ['name' => $o->customer_name, 'email' => $o->customer_email, 'cpf' => '***.***.***-'.substr($o->customer_cpf, -2)],
            'address' => [
                'cep' => $o->cep, 'street' => $o->street, 'number' => $o->address_number, 'complement' => $o->complement,
                'district' => $o->district, 'city' => $o->city, 'state' => $o->state,
            ],
            'items' => $o->items->map(fn ($i) => [
                'name' => $i->name, 'sku' => $i->sku, 'image' => $i->image, 'quantity' => $i->quantity,
                'unit_price' => $i->unit_price, 'total' => $i->total, 'preorder' => $i->preorder,
            ])->all(),
            'subtotal' => $o->subtotal, 'discount' => $o->discount, 'coupon_code' => $o->coupon_code,
            'shipping_method' => $o->shipping_method, 'shipping_days' => $o->shipping_days, 'shipping_price' => $o->shipping_price,
            'gift_wrap' => $o->gift_wrap, 'gift_wrap_price' => $o->gift_wrap_price,
            'payment_method' => $o->payment_method, 'payment_label' => $o->payment_label,
            'payment_discount' => $o->payment_discount, 'installments' => $o->installments, 'total' => $o->total,
            'tracking_code' => $o->tracking_code,
            'payment_instructions' => $o->status === 'aguardando_pagamento' && $o->payment_provider !== 'mercadopago' ? $cfg['payment_instructions'] : null,
            'payment' => $o->payment_provider ? [
                'provider' => $o->payment_provider,
                'status' => $o->payment_status,
                'approved' => in_array($o->status, Order::PAID, true),
                ...($o->status === 'aguardando_pagamento' ? array_intersect_key($o->payment_data ?? [], array_flip([
                    'pix_qr_code', 'pix_qr_code_base64', 'ticket_url', 'boleto_url', 'boleto_line', 'checkout_url', 'expires_at', 'error',
                ])) : []),
                'rejected' => in_array($o->payment_status, ['rejected', 'cancelled'], true) && $o->status === 'aguardando_pagamento',
            ] : null,
        ];
    }
}
