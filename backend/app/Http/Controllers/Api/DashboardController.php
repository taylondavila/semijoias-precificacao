<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Material;
use App\Models\Product;
use App\Support\Pricing;
use Brick\Math\BigDecimal;

class DashboardController extends Controller
{
    public function __invoke()
    {
        $products = Product::with('category:id,name')->get();
        $materials = Material::all();

        $materialStock = $materials->reduce(fn (BigDecimal $a, $m) => $a->plus(Pricing::d($m->stock_qty)->multipliedBy(Pricing::d($m->average_cost))), BigDecimal::zero());
        $productStockCost = BigDecimal::zero();
        $productStockSale = BigDecimal::zero();
        foreach ($products as $p) {
            $q = BigDecimal::max(Pricing::d($p->stock_qty), BigDecimal::zero());
            $productStockCost = $productStockCost->plus($q->multipliedBy(Pricing::d($p->unit_cost)));
            $productStockSale = $productStockSale->plus($q->multipliedBy(Pricing::d($p->sale_price)));
        }
        // Lucro potencial do estoque de produtos prontos (preço − custo − despesas sobre venda)
        $potentialProfit = $products->reduce(fn (BigDecimal $a, $p) => $a->plus(BigDecimal::max(Pricing::d($p->stock_qty), BigDecimal::zero())->multipliedBy(Pricing::d($p->unit_profit))), BigDecimal::zero());

        $withMargin = $products->filter(fn ($p) => $p->real_margin !== null && ! $p->pricing_error);
        $slim = fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'category' => $p->category?->name, 'photo_url' => $p->photo_url,
            'unit_cost' => Pricing::str($p->unit_cost, 2), 'sale_price' => $p->sale_price,
            'unit_profit' => Pricing::str($p->unit_profit, 2), 'real_margin' => Pricing::str($p->real_margin, 2),
        ];

        $byCategory = $products->groupBy(fn ($p) => $p->category?->name ?? 'Sem categoria')->map(function ($g, $name) {
            $cost = $g->reduce(fn (BigDecimal $a, $p) => $a->plus(Pricing::d($p->unit_cost)), BigDecimal::zero());
            $price = $g->reduce(fn (BigDecimal $a, $p) => $a->plus(Pricing::d($p->sale_price)), BigDecimal::zero());

            return ['category' => $name, 'products' => $g->count(), 'total_cost' => Pricing::str($cost, 2), 'total_price' => Pricing::str($price, 2),
                'avg_cost' => Pricing::str(Pricing::div($cost, $g->count()), 2)];
        })->values();

        return [
            'cards' => [
                'products' => $products->count(),
                'materials' => $materials->count(),
                'stock_cost' => Pricing::str($materialStock->plus($productStockCost), 2),
                'material_stock_cost' => Pricing::str($materialStock, 2),
                'product_stock_cost' => Pricing::str($productStockCost, 2),
                'stock_sale_value' => Pricing::str($productStockSale, 2),
                'potential_profit' => Pricing::str($potentialProfit, 2),
                'low_stock' => $materials->where('low_stock', true)->count()
                    + $products->filter(fn ($p) => Pricing::d($p->stock_min)->isPositive() && Pricing::d($p->stock_qty)->isLessThanOrEqualTo(Pricing::d($p->stock_min)))->count(),
                'pricing_errors' => $products->whereNotNull('pricing_error')->count(),
            ],
            'top_margin' => $withMargin->sortByDesc(fn ($p) => (float) $p->real_margin)->take(5)->map($slim)->values(),
            'bottom_margin' => $withMargin->sortBy(fn ($p) => (float) $p->real_margin)->take(5)->map($slim)->values(),
            'most_profitable' => $withMargin->sortByDesc(fn ($p) => (float) $p->unit_profit)->take(8)->map($slim)->values(),
            'cost_by_category' => $byCategory,
            'by_type' => $products->groupBy('type')->map(fn ($g, $t) => ['type' => $t, 'count' => $g->count()])->values(),
            'latest' => $products->sortByDesc('id')->take(5)->map($slim)->values(),
            'cost_vs_price' => $products->sortByDesc(fn ($p) => (float) $p->sale_price)->take(10)->map($slim)->values(),
        ];
    }
}
