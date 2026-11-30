<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Order;
use App\Services\Payments\OrderPayments;
use App\Services\Store\Checkout;
use App\Services\Store\OrderPresenter;
use App\Services\Store\StoreMail;
use App\Services\StoreContext;
use App\Support\Cpf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** Carrinho, checkout e consulta de pedido (público). */
class CheckoutController extends Controller
{
    public function __construct(private Checkout $checkout, private StoreContext $store, private OrderPayments $payments, private OrderPresenter $presenter, private StoreMail $mail) {}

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

        $customer = $request->attributes->get('customer');
        $order = $this->checkout->place($data, $request->ip(), $customer);
        if ($customer) {
            $this->rememberCheckoutData($customer, $data);
        }
        $order = $this->payments->start($order)->load('items');
        $this->mail->orderPlaced($order);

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

    /** Guarda CPF/telefone e o endereço usado, para a próxima compra vir preenchida. */
    private function rememberCheckoutData(Customer $customer, array $data): void
    {
        $customer->forceFill([
            'cpf' => $customer->cpf ?: preg_replace('/\D/', '', $data['cpf']),
            'phone' => $customer->phone ?: preg_replace('/\D/', '', $data['phone']),
        ])->save();
        $cep = preg_replace('/\D/', '', $data['cep']);
        $exists = $customer->addresses()->get()->contains(fn ($a) => preg_replace('/\D/', '', $a->cep) === $cep
            && mb_strtolower(trim($a->street)) === mb_strtolower(trim($data['street'])) && trim($a->number) === trim($data['number']));
        if (! $exists && $customer->addresses()->count() < 10) {
            $customer->addresses()->create([
                'cep' => substr($cep, 0, 5).'-'.substr($cep, 5), 'street' => $data['street'], 'number' => $data['number'],
                'complement' => $data['complement'] ?? null, 'district' => $data['district'], 'city' => $data['city'],
                'state' => mb_strtoupper($data['state']), 'is_default' => $customer->addresses()->doesntExist(),
            ]);
        }
    }

    private function present(Order $o): array
    {
        return $this->presenter->present($o);
    }
}
