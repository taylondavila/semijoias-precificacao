<?php

namespace App\Services;

use App\Models\Material;
use App\Models\PriceHistory;
use App\Models\Product;
use App\Support\Pricing;
use App\Support\PricingException;
use Brick\Math\BigDecimal;

/**
 * Recalcula custo e preço de um produto a partir da composição, despesas
 * e método de precificação, e grava o histórico quando algo muda.
 */
class ProductPricer
{
    public function materialCost(Product $product): BigDecimal
    {
        if ($product->type === 'revenda') {
            return Pricing::d($product->purchase_cost);
        }
        $product->loadMissing('components.material');
        $total = BigDecimal::zero();
        foreach ($product->components as $c) {
            $total = $total->plus(Pricing::d($c->quantity)->multipliedBy(Pricing::d($c->material?->unit_cost)));
        }

        return $total;
    }

    public function expensesOf(Product $product): array
    {
        $product->loadMissing('expenses');

        return $product->expenses->map(fn ($e) => ['mode' => $e->mode, 'value' => $e->value])->all();
    }

    public function compute(Product $product, mixed $quantity = 1): array
    {
        return Pricing::price(
            cost: $this->materialCost($product),
            method: $product->pricing_method,
            rate: $product->profit_rate,
            expenses: $this->expensesOf($product),
            additionalCost: $product->additional_cost,
            quantity: $quantity,
            manualPrice: $product->manual_price,
        );
    }

    /** Recalcula, salva o cache no produto e registra histórico se mudou. */
    public function refresh(Product $product, string $reason = 'Recálculo'): Product
    {
        $isNew = $product->wasRecentlyCreated && ! $product->priceHistories()->exists();
        $oldCost = $isNew ? null : $product->getOriginal('unit_cost');
        $oldPrice = $isNew ? null : $product->getOriginal('sale_price');

        try {
            $r = $this->compute($product);
            $product->material_cost = Pricing::str($r['material_cost'], 8);
            $product->unit_cost = Pricing::str($r['unit_cost'], 8);
            $product->sale_price = Pricing::str($r['unit_price'], 2);
            $product->unit_profit = Pricing::str($r['unit_profit'], 4);
            $product->real_margin = $r['real_margin'] ? Pricing::str($r['real_margin'], 4) : null;
            $product->pricing_error = null;
        } catch (PricingException $e) {
            $product->material_cost = Pricing::str($this->materialCost($product), 8);
            $product->unit_cost = $product->material_cost;
            $product->pricing_error = $e->getMessage();
        }
        $product->saveQuietly();

        $costChanged = $oldCost === null || ! Pricing::d($oldCost)->isEqualTo(Pricing::d($product->unit_cost));
        $priceChanged = $oldPrice === null || ! Pricing::d($oldPrice)->isEqualTo(Pricing::d($product->sale_price));
        if ($costChanged || $priceChanged) {
            PriceHistory::create([
                'user_id' => $product->user_id,
                'item_type' => Product::class,
                'item_id' => $product->id,
                'old_cost' => $oldCost,
                'new_cost' => $product->unit_cost,
                'old_price' => $oldPrice,
                'new_price' => $product->sale_price,
                'reason' => $reason,
            ]);
        }

        return $product;
    }

    /** Quando o custo de um material muda, recalcula todos os produtos que o usam. */
    public function refreshProductsUsing(Material $material): int
    {
        $products = Product::whereHas('components', fn ($q) => $q->where('material_id', $material->id))->get();
        foreach ($products as $p) {
            $this->refresh($p, "Custo do material {$material->name} alterado");
        }

        return $products->count();
    }
}
