<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Material;
use App\Models\PriceHistory;
use App\Models\Product;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Support\Pricing;
use Brick\Math\BigDecimal;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ReportController extends Controller
{
    public const TYPES = ['custo', 'preco', 'lucro', 'materiais', 'estoque', 'rentaveis', 'margem_baixa', 'historico'];

    public function show(Request $request, string $type)
    {
        abort_unless(in_array($type, self::TYPES, true), 404);
        $f = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'category_id' => ['nullable', Owned::exists('categories')],
            'product_id' => ['nullable', Owned::exists('products')],
            'limit' => ['nullable', 'integer', 'min:1', 'max:500'],
        ]);

        return match ($type) {
            'custo', 'preco', 'lucro', 'rentaveis', 'margem_baixa' => $this->products($type, $f),
            'materiais' => $this->materialsUsed($f),
            'estoque' => $this->stock($f),
            'historico' => $this->history($f),
        };
    }

    private function productQuery(array $f)
    {
        $q = Product::with(['category:id,name', 'components.material:id,name,unit_cost,calc_type,unit_id']);
        if (! empty($f['category_id'])) {
            $q->where('category_id', $f['category_id']);
        }
        if (! empty($f['product_id'])) {
            $q->where('id', $f['product_id']);
        }
        if (! empty($f['from'])) {
            $q->whereDate('updated_at', '>=', $f['from']);
        }
        if (! empty($f['to'])) {
            $q->whereDate('updated_at', '<=', $f['to']);
        }

        return $q;
    }

    private function products(string $type, array $f): array
    {
        $products = $this->productQuery($f)->get();
        $expected = Pricing::d(Setting::current()->expected_margin);

        $rows = $products->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'category' => $p->category?->name, 'type' => $p->type,
            'material_cost' => Pricing::str($p->material_cost, 2), 'unit_cost' => Pricing::str($p->unit_cost, 2),
            'sale_price' => $p->sale_price, 'unit_profit' => Pricing::str($p->unit_profit, 2),
            'real_margin' => $p->real_margin !== null ? Pricing::str($p->real_margin, 2) : null,
            'stock_qty' => Pricing::str($p->stock_qty, 4), 'unit' => $p->stock_unit,
            'potential_profit' => Pricing::str(BigDecimal::max(Pricing::d($p->stock_qty), BigDecimal::zero())->multipliedBy(Pricing::d($p->unit_profit)), 2),
            'components' => $p->components->map(fn ($c) => ['name' => $c->material?->name, 'quantity' => $c->quantity, 'cost' => Pricing::str($c->cost, 2)]),
            'manual' => $p->manual_price !== null, 'pricing_error' => $p->pricing_error,
        ]);

        $rows = match ($type) {
            'custo' => $rows->sortByDesc(fn ($r) => (float) $r['unit_cost']),
            'preco' => $rows->sortByDesc(fn ($r) => (float) $r['sale_price']),
            'lucro' => $rows->sortByDesc(fn ($r) => (float) $r['potential_profit']),
            'rentaveis' => $rows->filter(fn ($r) => $r['real_margin'] !== null)->sortByDesc(fn ($r) => (float) $r['unit_profit'])->take($f['limit'] ?? 20),
            'margem_baixa' => $rows->filter(fn ($r) => $r['real_margin'] === null || Pricing::d($r['real_margin'])->isLessThan($expected))->sortBy(fn ($r) => (float) $r['real_margin']),
        };

        $sum = fn ($k) => Pricing::str($rows->reduce(fn (BigDecimal $a, $r) => $a->plus(Pricing::d($r[$k])), BigDecimal::zero()), 2);

        return [
            'type' => $type,
            'expected_margin' => Pricing::str($expected, 2),
            'rows' => $rows->values(),
            'totals' => ['count' => $rows->count(), 'unit_cost' => $sum('unit_cost'), 'sale_price' => $sum('sale_price'), 'potential_profit' => $sum('potential_profit')],
        ];
    }

    private function materialsUsed(array $f): array
    {
        $q = StockMovement::where('item_type', Material::class)->where('type', 'producao')->with('item:id,name,sku,calc_type,unit_id,average_cost');
        if (! empty($f['from'])) {
            $q->whereDate('created_at', '>=', $f['from']);
        }
        if (! empty($f['to'])) {
            $q->whereDate('created_at', '<=', $f['to']);
        }
        if (! empty($f['product_id'])) {
            $q->whereHas('production', fn ($w) => $w->where('product_id', $f['product_id']));
        }
        if (! empty($f['category_id'])) {
            $q->whereIn('item_id', Material::where('category_id', $f['category_id'])->pluck('id'));
        }

        $rows = $q->get()->groupBy('item_id')->map(function ($g) {
            $m = $g->first()->item;
            $qty = $g->reduce(fn (BigDecimal $a, $mv) => $a->plus(Pricing::d($mv->quantity)->abs()), BigDecimal::zero());
            $cost = $g->reduce(fn (BigDecimal $a, $mv) => $a->plus(Pricing::d($mv->quantity)->abs()->multipliedBy(Pricing::d($mv->unit_cost))), BigDecimal::zero());

            return ['material_id' => $m?->id, 'name' => $m?->name, 'sku' => $m?->sku, 'unit' => $m?->consumption_unit, 'quantity' => Pricing::str($qty, 2), 'cost' => Pricing::str($cost, 2), 'movements' => $g->count()];
        })->sortByDesc(fn ($r) => (float) $r['cost'])->values();

        // Uso planejado pelas composições (independente de produção)
        $planned = Material::withCount('components')->get()->filter(fn ($m) => $m->components_count > 0)
            ->map(fn ($m) => ['name' => $m->name, 'sku' => $m->sku, 'products' => $m->components_count])->values();

        return ['type' => 'materiais', 'rows' => $rows, 'in_compositions' => $planned,
            'totals' => ['cost' => Pricing::str($rows->reduce(fn (BigDecimal $a, $r) => $a->plus(Pricing::d($r['cost'])), BigDecimal::zero()), 2)]];
    }

    private function stock(array $f): array
    {
        $mq = Material::with('category:id,name', 'unit:id,abbreviation');
        $pq = Product::with('category:id,name');
        if (! empty($f['category_id'])) {
            $mq->where('category_id', $f['category_id']);
            $pq->where('category_id', $f['category_id']);
        }
        if (! empty($f['product_id'])) {
            $pq->where('id', $f['product_id']);
        }
        $materials = $mq->orderBy('name')->get()->map(fn ($m) => [
            'id' => $m->id, 'name' => $m->name, 'sku' => $m->sku, 'category' => $m->category?->name, 'unit' => $m->consumption_unit,
            'stock_qty' => Pricing::str($m->stock_qty, 2), 'stock_min' => Pricing::str($m->stock_min, 2),
            'average_cost' => Pricing::str($m->average_cost, 4), 'value' => $m->stock_value, 'low_stock' => $m->low_stock,
        ]);
        $products = $pq->orderBy('name')->get()->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'category' => $p->category?->name,
            'unit' => $p->stock_unit, 'stock_qty' => Pricing::str($p->stock_qty, 4), 'stock_min' => Pricing::str($p->stock_min, 4),
            'unit_cost' => Pricing::str($p->unit_cost, 2), 'sale_price' => $p->sale_price,
            'cost_value' => Pricing::str(Pricing::d($p->stock_qty)->multipliedBy(Pricing::d($p->unit_cost)), 2),
            'sale_value' => Pricing::str(Pricing::d($p->stock_qty)->multipliedBy(Pricing::d($p->sale_price)), 2),
            'low_stock' => Pricing::d($p->stock_min)->isPositive() && Pricing::d($p->stock_qty)->isLessThanOrEqualTo(Pricing::d($p->stock_min)),
        ]);
        $sum = fn ($c, $k) => Pricing::str($c->reduce(fn (BigDecimal $a, $r) => $a->plus(Pricing::d($r[$k])), BigDecimal::zero()), 2);

        $movQ = StockMovement::query();
        if (! empty($f['from'])) {
            $movQ->whereDate('created_at', '>=', $f['from']);
        }
        if (! empty($f['to'])) {
            $movQ->whereDate('created_at', '<=', $f['to']);
        }

        return ['type' => 'estoque', 'materials' => $materials, 'products' => $products,
            'movements_by_type' => $movQ->selectRaw('type, count(*) as total')->groupBy('type')->pluck('total', 'type'),
            'totals' => ['materials_value' => $sum($materials, 'value'), 'products_cost' => $sum($products, 'cost_value'), 'products_sale' => $sum($products, 'sale_value')]];
    }

    private function history(array $f): array
    {
        $q = PriceHistory::with('item:id,name,sku')->latest('id');
        if (! empty($f['product_id'])) {
            $q->where('item_type', Product::class)->where('item_id', $f['product_id']);
        }
        if (! empty($f['from'])) {
            $q->whereDate('created_at', '>=', $f['from']);
        }
        if (! empty($f['to'])) {
            $q->whereDate('created_at', '<=', $f['to']);
        }

        return ['type' => 'historico', 'rows' => $q->limit($f['limit'] ?? 300)->get()->map(fn ($h) => [
            'id' => $h->id, 'item' => $h->item?->name, 'item_kind' => $h->item_type === Product::class ? 'produto' : 'material',
            'old_cost' => $h->old_cost, 'new_cost' => $h->new_cost, 'old_price' => $h->old_price, 'new_price' => $h->new_price,
            'reason' => $h->reason, 'created_at' => $h->created_at,
        ])];
    }
}
