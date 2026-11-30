<?php

namespace App\Services\Store;

use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Services\StoreContext;
use App\Support\Pricing;
use App\Support\StorePrice;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Carrinho e checkout da loja. O navegador só envia ids e quantidades:
 * preços, estoque, cupom, frete e descontos são sempre recalculados aqui.
 */
class Checkout
{
    public function __construct(private StoreContext $store, private Reservations $reservations) {}

    /**
     * @param  array{items?:array<int,array{id:int,quantity:int}>, coupon?:?string, cep?:?string, shipping_id?:?string, gift_wrap?:bool, payment_method?:?string}  $in
     */
    public function quote(array $in): array
    {
        $ownerId = $this->store->ownerId();
        $cfg = $this->store->config();

        // Junta itens repetidos.
        $wanted = [];
        foreach ($in['items'] ?? [] as $it) {
            $id = (int) $it['id'];
            $wanted[$id] = ($wanted[$id] ?? 0) + max(0, (int) $it['quantity']);
        }

        $products = Product::withoutGlobalScopes()->with('images')
            ->where('user_id', $ownerId)->where('store_active', true)->whereNull('pricing_error')->where('sale_price', '>', 0)
            ->whereIn('id', array_keys($wanted))->get()->keyBy('id');
        $this->reservations->forget();
        $reserved = $this->reservations->for(array_keys($wanted));

        $lines = [];
        $issues = [];
        $subtotal = BigDecimal::zero();
        foreach ($wanted as $id => $qty) {
            $p = $products[$id] ?? null;
            if (! $p) {
                $issues[] = ['id' => $id, 'message' => 'Um produto do seu carrinho não está mais disponível e foi removido.'];

                continue;
            }
            $stock = (int) floor((float) $p->stock_qty) - ($reserved[$id] ?? 0);
            $preorder = $stock <= 0 && $p->allow_preorder;
            $max = $stock > 0 ? min($stock, 99) : ($p->allow_preorder ? 10 : 0);
            if ($max === 0) {
                $issues[] = ['id' => $id, 'message' => "{$p->name} esgotou e foi removido do carrinho."];

                continue;
            }
            if ($qty > $max) {
                $issues[] = ['id' => $id, 'message' => "{$p->name}: quantidade ajustada para {$max}, o máximo disponível."];
                $qty = $max;
            }
            if ($qty < 1) {
                continue;
            }
            $price = StorePrice::forProduct($p, (int) $cfg['max_installments'], $cfg['min_installment']);
            $total = Pricing::d($price['price'])->multipliedBy($qty)->toScale(2, RoundingMode::HalfUp);
            $subtotal = $subtotal->plus($total);
            $lines[] = [
                'id' => $p->id, 'slug' => $p->slug, 'name' => $p->name, 'sku' => $p->sku,
                'image' => $p->photo_url ?? $p->images->first()?->url,
                'unit_price' => $price['price'], 'original_price' => $price['original_price'],
                'quantity' => $qty, 'max_quantity' => $max, 'preorder' => $preorder, 'total' => (string) $total,
            ];
        }

        // Cupom (sobre os produtos).
        $discount = BigDecimal::zero();
        $coupon = null;
        $code = mb_strtoupper(trim((string) ($in['coupon'] ?? '')));
        if ($code !== '') {
            $c = Coupon::withoutGlobalScopes()->where('user_id', $ownerId)->where('code', $code)->first();
            $error = $this->couponError($c, $subtotal);
            if ($error) {
                $coupon = ['code' => $code, 'valid' => false, 'message' => $error, 'discount' => '0.00'];
            } else {
                $discount = $c->type === 'percentual'
                    ? $subtotal->multipliedBy($c->value)->dividedBy(100, 2, RoundingMode::HalfUp)
                    : BigDecimal::min(Pricing::d($c->value), $subtotal)->toScale(2);
                $coupon = [
                    'code' => $c->code, 'valid' => true, 'discount' => (string) $discount,
                    'label' => $c->type === 'percentual' ? rtrim(rtrim((string) $c->value, '0'), '.').'% de desconto' : 'Desconto de R$ '.number_format((float) $c->value, 2, ',', '.'),
                ];
            }
        }
        $afterDiscount = $subtotal->minus($discount);

        // Embalagem para presente.
        $giftPrice = filled($cfg['gift_wrap_price']) ? Pricing::d($cfg['gift_wrap_price'])->toScale(2) : null;
        $giftOffered = $giftPrice !== null && $giftPrice->isPositive();
        $gift = $giftOffered && ! empty($in['gift_wrap']);

        // Frete.
        $cep = preg_replace('/\D/', '', (string) ($in['cep'] ?? ''));
        $shipping = $this->shippingOptions($subtotal);
        $selected = null;
        if (strlen($cep) === 8) {
            $selected = collect($shipping['options'])->firstWhere('id', $in['shipping_id'] ?? null);
        }
        $shipPrice = $selected ? Pricing::d($selected['price']) : BigDecimal::zero();

        // Forma de pagamento (desconto no Pix sobre os produtos já com cupom).
        $methods = $this->paymentMethods();
        $method = in_array($in['payment_method'] ?? null, $methods, true) ? $in['payment_method'] : null;
        $pixPct = Pricing::d($cfg['pix_discount_pct'] ?? 0);
        $payDiscount = $method === 'pix' && $pixPct->isPositive()
            ? $afterDiscount->multipliedBy($pixPct)->dividedBy(100, 2, RoundingMode::HalfUp)
            : BigDecimal::zero();

        $total = $afterDiscount->plus($gift ? $giftPrice : 0)->plus($shipPrice)->minus($payDiscount)->toScale(2);
        $installments = StorePrice::installments($total, (int) $cfg['max_installments'], $cfg['min_installment']);

        return [
            'items' => $lines,
            'issues' => $issues,
            'count' => array_sum(array_column($lines, 'quantity')),
            'subtotal' => (string) $subtotal->toScale(2),
            'coupon' => $coupon,
            'discount' => (string) $discount->toScale(2),
            'gift_wrap' => ['offered' => $giftOffered, 'price' => $giftPrice ? (string) $giftPrice : null, 'selected' => $gift],
            'shipping' => [
                'cep' => strlen($cep) === 8 ? $cep : null,
                'options' => strlen($cep) === 8 ? $shipping['options'] : [],
                'selected' => $selected,
                'free_shipping_min' => $shipping['free_shipping_min'],
                'remaining_for_free' => $shipping['remaining_for_free'],
            ],
            'payment' => [
                'methods' => $methods,
                'method' => $method,
                'pix_discount_pct' => (string) $pixPct->strippedOfTrailingZeros(),
                'discount' => (string) $payDiscount->toScale(2),
                'max_installments' => $installments['count'],
            ],
            'total' => (string) $total,
            'installments' => $installments,
        ];
    }

    /** Opções de frete pelas regras do painel; grátis na primeira opção acima do mínimo. */
    public function shippingOptions(BigDecimal $subtotal): array
    {
        $cfg = $this->store->config();
        $freeMin = filled($cfg['free_shipping_min']) ? Pricing::d($cfg['free_shipping_min']) : null;
        $free = $freeMin !== null && $freeMin->isPositive() && $subtotal->isGreaterThanOrEqualTo($freeMin);

        return [
            'options' => collect($cfg['shipping_options'] ?? [])->values()->map(fn ($o, $i) => [
                'id' => 'opcao-'.($i + 1),
                'name' => $o['name'],
                'days' => $o['days'] ?? null,
                'price' => $free && $i === 0 ? '0.00' : (string) Pricing::d($o['price'] ?? 0)->toScale(2),
                'free' => $free && $i === 0,
            ])->all(),
            'free_shipping_min' => $freeMin && $freeMin->isPositive() ? (string) $freeMin->toScale(2) : null,
            'remaining_for_free' => $freeMin && $freeMin->isPositive() && ! $free ? (string) $freeMin->minus($subtotal)->toScale(2) : null,
        ];
    }

    public function paymentMethods(): array
    {
        $m = array_values(array_intersect(array_keys(Order::PAYMENT_METHODS), (array) ($this->store->config()['payment_methods'] ?? [])));

        return $m ?: ['pix'];
    }

    private function couponError(?Coupon $c, BigDecimal $subtotal): ?string
    {
        if (! $c || ! $c->active) {
            return 'Cupom inválido.';
        }
        if ($c->starts_at && $c->starts_at->isFuture()) {
            return 'Este cupom ainda não está valendo.';
        }
        if ($c->ends_at && $c->ends_at->isPast()) {
            return 'Este cupom expirou.';
        }
        if ($c->max_uses !== null && $c->used_count >= $c->max_uses) {
            return 'Este cupom já atingiu o limite de usos.';
        }
        if ($c->min_subtotal !== null && $subtotal->isLessThan(Pricing::d($c->min_subtotal))) {
            return 'Cupom válido para compras a partir de R$ '.number_format((float) $c->min_subtotal, 2, ',', '.').'.';
        }

        return null;
    }

    /**
     * Cria o pedido aguardando pagamento e reserva o estoque. Os produtos ficam
     * travados durante a transação para não vender a mesma peça duas vezes.
     */
    public function place(array $data, ?string $ip = null, ?Customer $customer = null): Order
    {
        $ownerId = $this->store->ownerId();
        $cfg = $this->store->config();

        return DB::transaction(function () use ($data, $ip, $ownerId, $cfg, $customer) {
            $ids = collect($data['items'])->pluck('id')->map(fn ($i) => (int) $i)->unique()->sort()->values();
            Product::withoutGlobalScopes()->where('user_id', $ownerId)->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get(['id']);
            if (filled($data['coupon'] ?? null)) {
                Coupon::withoutGlobalScopes()->where('user_id', $ownerId)->where('code', mb_strtoupper(trim($data['coupon'])))->lockForUpdate()->first();
            }

            $q = $this->quote($data);
            $fail = fn (string $msg) => throw new HttpResponseException(response()->json(['message' => $msg, 'quote' => $q], 409));
            if ($q['issues']) {
                $fail('Seu carrinho foi atualizado: '.$q['issues'][0]['message']);
            }
            if (! $q['items']) {
                $fail('Seu carrinho está vazio.');
            }
            if ($q['coupon'] && ! $q['coupon']['valid']) {
                $fail($q['coupon']['message']);
            }
            if (! $q['shipping']['selected']) {
                $fail('Escolha uma opção de entrega.');
            }
            if (! $q['payment']['method']) {
                $fail('Escolha uma forma de pagamento.');
            }
            if (($data['expected_total'] ?? null) !== null && ! Pricing::d($data['expected_total'])->isEqualTo(Pricing::d($q['total']))) {
                $fail('Os valores do pedido mudaram. Confira o novo total antes de confirmar.');
            }

            $installments = $q['payment']['method'] === 'cartao' ? max(1, min((int) ($data['installments'] ?? 1), $q['payment']['max_installments'])) : 1;
            $order = Order::create([
                'user_id' => $ownerId,
                'customer_id' => $customer?->id,
                'number' => 'TMP-'.Str::random(20),
                'access_token' => Str::random(48),
                'status' => 'aguardando_pagamento',
                'customer_name' => $data['name'],
                'customer_email' => mb_strtolower($data['email']),
                'customer_cpf' => preg_replace('/\D/', '', $data['cpf']),
                'customer_phone' => preg_replace('/\D/', '', $data['phone']),
                'marketing_opt_in' => (bool) ($data['marketing_opt_in'] ?? false),
                'cep' => $q['shipping']['cep'],
                'street' => $data['street'],
                'address_number' => $data['number'],
                'complement' => $data['complement'] ?? null,
                'district' => $data['district'],
                'city' => $data['city'],
                'state' => mb_strtoupper($data['state']),
                'shipping_method' => $q['shipping']['selected']['name'],
                'shipping_days' => $q['shipping']['selected']['days'],
                'subtotal' => $q['subtotal'],
                'discount' => $q['discount'],
                'coupon_code' => $q['coupon']['code'] ?? null,
                'shipping_price' => $q['shipping']['selected']['price'],
                'gift_wrap' => $q['gift_wrap']['selected'],
                'gift_wrap_price' => $q['gift_wrap']['selected'] ? $q['gift_wrap']['price'] : 0,
                'payment_method' => $q['payment']['method'],
                'payment_discount' => $q['payment']['discount'],
                'total' => $q['total'],
                'installments' => $installments,
                'expires_at' => now()->addHours(max(1, (int) ($cfg['order_expiry_hours'] ?? 48))),
                'ip' => $ip,
            ]);
            $order->number = ($cfg['order_prefix'] ?: 'PED').'-'.(10000 + $order->id);
            $order->save();

            foreach ($q['items'] as $l) {
                $order->items()->create([
                    'product_id' => $l['id'], 'name' => $l['name'], 'sku' => $l['sku'], 'image' => $l['image'],
                    'quantity' => $l['quantity'], 'unit_price' => $l['unit_price'], 'original_price' => $l['original_price'],
                    'total' => $l['total'], 'preorder' => $l['preorder'],
                ]);
            }
            if ($order->coupon_code) {
                Coupon::withoutGlobalScopes()->where('user_id', $ownerId)->where('code', $order->coupon_code)->increment('used_count');
            }
            $this->reservations->forget();

            return $order->load('items');
        });
    }

    /** Pedidos pendentes fora do prazo passam a "expirado" (a reserva já não conta). */
    public static function expireStale(int $ownerId): void
    {
        Order::withoutGlobalScopes()->where('user_id', $ownerId)->where('status', 'aguardando_pagamento')
            ->where('expires_at', '<', now())->update(['status' => 'expirado', 'updated_at' => now()]);
    }
}
