<?php

namespace App\Support;

use App\Models\Product;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Support\Carbon;

/** Preço exibido na loja: promoção vigente, desconto e parcelamento. Nunca usa custo. */
final class StorePrice
{
    public static function promoActive(Product $p, ?Carbon $now = null): bool
    {
        $now ??= now();
        if ($p->promo_price === null) {
            return false;
        }
        if (! Pricing::d($p->promo_price)->isLessThan(Pricing::d($p->sale_price))) {
            return false;
        }
        if ($p->promo_starts_at && $p->promo_starts_at->gt($now)) {
            return false;
        }
        if ($p->promo_ends_at && $p->promo_ends_at->lt($now)) {
            return false;
        }

        return true;
    }

    public static function current(Product $p): BigDecimal
    {
        return Pricing::d(self::promoActive($p) ? $p->promo_price : $p->sale_price);
    }

    /** @return array{price:string, original_price:?string, discount_pct:?int, installments:array{count:int, value:string}} */
    public static function forProduct(Product $p, int $maxInstallments, mixed $minInstallment): array
    {
        $price = self::current($p);
        $promo = self::promoActive($p);
        $discount = null;
        if ($promo) {
            $sale = Pricing::d($p->sale_price);
            $discount = (int) BigDecimal::one()->minus($price->dividedBy($sale, 6, RoundingMode::HalfUp))
                ->multipliedBy(100)->toScale(0, RoundingMode::HalfUp)->toInt();
        }

        return [
            'price' => (string) $price->toScale(2, RoundingMode::HalfUp),
            'original_price' => $promo ? (string) Pricing::d($p->sale_price)->toScale(2) : null,
            'discount_pct' => $discount ?: null,
            'installments' => self::installments($price, $maxInstallments, $minInstallment),
        ];
    }

    /** Maior número de parcelas sem juros respeitando o valor mínimo da parcela. */
    public static function installments(BigDecimal $price, int $max, mixed $min): array
    {
        $min = Pricing::d($min);
        $count = max(1, $max);
        while ($count > 1 && $price->dividedBy($count, 2, RoundingMode::HalfUp)->isLessThan($min)) {
            $count--;
        }

        return ['count' => $count, 'value' => (string) $price->dividedBy($count, 2, RoundingMode::HalfUp)];
    }

    /** Expressão SQL do preço vigente, para filtrar e ordenar no banco. */
    public static function sql(): array
    {
        $now = now()->toDateTimeString();
        $expr = '(CASE WHEN products.promo_price IS NOT NULL AND products.promo_price < products.sale_price'
            .' AND (products.promo_starts_at IS NULL OR products.promo_starts_at <= ?)'
            .' AND (products.promo_ends_at IS NULL OR products.promo_ends_at >= ?)'
            .' THEN products.promo_price ELSE products.sale_price END)';

        return [$expr, [$now, $now]];
    }
}
