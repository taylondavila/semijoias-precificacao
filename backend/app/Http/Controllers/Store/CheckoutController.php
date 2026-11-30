<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\Payments\OrderPayments;
use App\Services\Store\Checkout;
use App\Services\StoreContext;
use App\Support\Cpf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** Carrinho, checkout e consulta de pedido (público). */
class CheckoutController extends Controller
{
    public function __construct(private Checkout $checkout, private StoreContext $store, private OrderPayments $payments) {}

    private function cartRules(): array
    {
        return [
            'items' => ['present', 'array', 'max:50'],
            'items.*.id' => ['required', 'integer'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'coupon' => ['nullable', 'string', 'max:40'],
            'cep' => ['nullable', 'string', 'regex:/^\d{5}-?\d{3}$/'],
            'shipping_id' => ['nullable', 'string', 'max:20'],
            'gift_wrap' => ['nullable', 'boolean'],
            'payment_method' => ['nullable', 'string', 'in:pix,cartao,boleto'],
        ];
    }

    public function quote(Request $request)
    {
        return $this->checkout->quote($request->validate($this->cartRules()));
    }

    public function place(Request $request)
    {
        $data = $request->validate([
            ...$this->cartRules(),
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'cep' => ['required', 'string', 'regex:/^\d{5}-?\d{3}$/'],
            'shipping_id' => ['required', 'string', 'max:20'],
            'payment_method' => ['required', 'string', 'in:pix,cartao,boleto'],
            'installments' => ['nullable', 'integer', 'min:1', 'max:12'],
            'expected_total' => ['nullable', 'numeric'],
            'name' => ['required', 'string', 'min:5', 'max:120', 'regex:/\S+\s+\S+/'],
            'email' => ['required', 'email', 'max:160'],
            'cpf' => ['required', 'string', function ($attr, $value, $fail) {
                if (! Cpf::valid($value)) {
                    $fail('CPF inválido.');
                }
            }],
            'phone' => ['required', 'string', 'regex:/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/'],
            'marketing_opt_in' => ['nullable', 'boolean'],
            'street' => ['required', 'string', 'max:160'],
            'number' => ['required', 'string', 'max:20'],
            'complement' => ['nullable', 'string', 'max:80'],
            'district' => ['required', 'string', 'max:80'],
            'city' => ['required', 'string', 'max:80'],
            'state' => ['required', 'string', 'size:2', 'in:AC,AL,AP,AM,BA,CE,DF,ES,GO,MA,MT,MS,MG,PA,PB,PR,PE,PI,RJ,RN,RS,RO,RR,SC,SP,SE,TO,ac,al,ap,am,ba,ce,df,es,go,ma,mt,ms,mg,pa,pb,pr,pe,pi,rj,rn,rs,ro,rr,sc,sp,se,to'],
        ], [
            'name.regex' => 'Informe nome e sobrenome.',
            'phone.regex' => 'Telefone inválido. Use DDD + número.',
            'state.in' => 'UF inválida.',
        ]);

        $order = $this->checkout->place($data, $request->ip());
        $order = $this->payments->start($order)->load('items');

        return response()->json(['number' => $order->number, 'token' => $order->access_token, 'order' => $this->present($order)], 201);
    }

    /** Página de confirmação: precisa do token devolvido na criação. */
    public function show(Request $request, string $number)
    {
        $order = $this->find($number);
        abort_unless(hash_equals($order->access_token, (string) $request->query('token')), 404, 'Pedido não encontrado.');

        // Volta do Mercado Pago (cartão) ou consulta periódica da página do Pix/boleto.
        if ($order->status === 'aguardando_pagamento' && $order->payment_provider === 'mercadopago' && $this->payments->enabled()) {
            $pid = $request->query('payment_id') ?: ($request->boolean('sync') ? $order->payment_id : null);
            if ($pid && preg_match('/^\d{1,20}$/', (string) $pid) && Cache::add("mp-sync:{$order->id}:{$pid}", 1, 8)) {
                try {
                    $this->payments->sync((string) $pid, $order);
                    $order = $this->find($number);
                } catch (Throwable) {
                    // segue mostrando o último status conhecido
                }
            }
        }

        return $this->present($order);
    }

    /** Gera a cobrança de novo (ex.: falha momentânea, Pix vencido, cliente quer outro boleto). */
    public function pay(Request $request, string $number)
    {
        $order = $this->find($number);
        abort_unless(hash_equals($order->access_token, (string) $request->input('token')), 404, 'Pedido não encontrado.');
        abort_unless($order->status === 'aguardando_pagamento', 409, 'Este pedido não está aguardando pagamento.');
        abort_if($order->payment_attempts >= 8, 429, 'Muitas tentativas. Fale com a loja pelo WhatsApp.');

        return $this->present($this->payments->start($order)->load('items'));
    }

    /** Acompanhar pedido pelo número + e-mail da compra. */
    public function lookup(Request $request)
    {
        $data = $request->validate(['number' => ['required', 'string', 'max:30'], 'email' => ['required', 'email']]);
        $order = Order::withoutGlobalScopes()->where('user_id', $this->store->ownerId())
            ->where('number', mb_strtoupper(trim(ltrim($data['number'], '#'))))->first();
        abort_unless($order && mb_strtolower($data['email']) === $order->customer_email, 404, 'Não encontramos um pedido com esse número e e-mail.');

        return $this->present($this->find($order->number));
    }

    private function find(string $number): Order
    {
        $ownerId = $this->store->ownerId();
        Checkout::expireStale($ownerId);

        return Order::withoutGlobalScopes()->with('items')->where('user_id', $ownerId)->where('number', $number)->firstOrFail();
    }

    /** Dados do pedido para a cliente (sem IP, CPF completo ou observações internas). */
    private function present(Order $o): array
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
