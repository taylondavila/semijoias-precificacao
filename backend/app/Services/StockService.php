<?php

namespace App\Services;

use App\Models\Material;
use App\Models\PriceHistory;
use App\Models\Product;
use App\Models\Production;
use App\Models\StockMovement;
use App\Support\Pricing;
use App\Support\StockUnit;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StockService
{
    /**
     * Registra uma movimentação manual.
     * entrada: soma e atualiza o custo médio (materiais)
     * saida/perda: subtrai (não permite saldo negativo)
     * ajuste: define o saldo absoluto informado
     */
    public function move(Model $item, string $type, mixed $quantity, mixed $unitCost = null, ?string $notes = null): StockMovement
    {
        return DB::transaction(function () use ($item, $type, $quantity, $unitCost, $notes) {
            /** @var Material|Product $item */
            $item = $item->newQuery()->lockForUpdate()->findOrFail($item->getKey());
            $current = Pricing::d($item->stock_qty);
            // Produto: a quantidade precisa combinar com a unidade (inteira em UN/PC/CX..., fração em KG/M/L...).
            $qty = $item instanceof Product ? StockUnit::check($item->stock_unit, $quantity) : Pricing::d($quantity);
            if ($qty->strippedOfTrailingZeros()->getScale() > 4) {
                throw ValidationException::withMessages(['quantity' => 'Use no máximo 4 casas decimais.']);
            }
            $cost = $unitCost !== null && $unitCost !== '' ? Pricing::d($unitCost) : Pricing::d($item instanceof Material ? $item->average_cost : $item->unit_cost);

            if ($type === 'ajuste') {
                if ($qty->isNegative()) {
                    throw ValidationException::withMessages(['quantity' => 'O saldo ajustado não pode ser negativo.']);
                }
                $delta = $qty->minus($current);
                if ($delta->isZero()) {
                    throw ValidationException::withMessages(['quantity' => 'O saldo já é '.Pricing::str($current, 4).'. Informe o saldo correto para ajustar.']);
                }
            } else {
                if ($qty->isNegativeOrZero()) {
                    throw ValidationException::withMessages(['quantity' => 'A quantidade deve ser maior que zero.']);
                }
                $delta = $type === 'entrada' ? $qty : $qty->negated();
            }

            $newBalance = $current->plus($delta);
            if ($newBalance->isNegative()) {
                throw ValidationException::withMessages(['quantity' => 'Estoque insuficiente. Saldo atual: '.Pricing::str($current, 2).'.']);
            }

            if ($type === 'entrada' && $item instanceof Material) {
                $oldAvg = $item->average_cost;
                $item->average_cost = Pricing::str(Pricing::weightedAverage($current, $item->average_cost, $qty, $cost), 8);
                if (! Pricing::d($oldAvg)->isEqualTo(Pricing::d($item->average_cost))) {
                    PriceHistory::create([
                        'user_id' => $item->user_id, 'item_type' => Material::class, 'item_id' => $item->id,
                        'old_cost' => $oldAvg, 'new_cost' => $item->average_cost, 'reason' => 'Custo médio atualizado por entrada',
                    ]);
                }
            }

            $item->stock_qty = Pricing::str($newBalance, 4);
            $item->saveQuietly();

            return StockMovement::create([
                'item_type' => $item::class, 'item_id' => $item->id, 'type' => $type,
                'quantity' => Pricing::str($delta, 4), 'unit_cost' => Pricing::str($cost, 8),
                'balance_after' => $item->stock_qty, 'notes' => $notes,
            ]);
        });
    }

    /** Necessidade de materiais para produzir N unidades. */
    public function requirements(Product $product, mixed $quantity): array
    {
        $product->loadMissing('components.material');
        $n = Pricing::d($quantity);
        $need = [];
        foreach ($product->components as $c) {
            $id = $c->material_id;
            $need[$id] ??= ['material' => $c->material, 'required' => BigDecimal::zero()];
            $need[$id]['required'] = $need[$id]['required']->plus(Pricing::d($c->quantity)->multipliedBy($n));
        }

        return array_map(fn ($r) => [
            'material_id' => $r['material']->id,
            'name' => $r['material']->name,
            'unit' => $r['material']->consumption_unit,
            'required' => Pricing::str($r['required'], 4),
            'available' => Pricing::str($r['material']->stock_qty, 4),
            'missing' => Pricing::str(BigDecimal::max($r['required']->minus(Pricing::d($r['material']->stock_qty)), BigDecimal::zero()), 4),
        ], array_values($need));
    }

    /** Produz N unidades: baixa os materiais da composição e dá entrada no produto. */
    public function produce(Product $product, mixed $quantity, bool $allowNegative = false, ?string $notes = null): Production
    {
        $n = StockUnit::check($product->stock_unit, $quantity);
        if ($n->isNegativeOrZero()) {
            throw ValidationException::withMessages(['quantity' => 'A quantidade produzida deve ser maior que zero.']);
        }
        if ($product->type !== 'montado' || $product->components()->count() === 0) {
            throw ValidationException::withMessages(['product_id' => 'Só é possível produzir produtos montados com composição cadastrada.']);
        }

        return DB::transaction(function () use ($product, $n, $allowNegative, $notes) {
            $product = Product::lockForUpdate()->findOrFail($product->id);
            $product->load('components');
            Material::whereIn('id', $product->components->pluck('material_id'))->lockForUpdate()->get();
            $product->load('components.material');

            $req = $this->requirements($product, $n);
            $short = array_filter($req, fn ($r) => Pricing::d($r['missing'])->isPositive());
            if ($short && ! $allowNegative) {
                $list = implode('; ', array_map(fn ($r) => "{$r['name']}: faltam {$r['missing']} {$r['unit']}", $short));
                throw ValidationException::withMessages(['quantity' => "Materiais insuficientes ({$list})."]);
            }

            $unitCost = Pricing::d($product->unit_cost);
            $production = Production::create([
                'product_id' => $product->id, 'quantity' => Pricing::str($n, 4),
                'unit_cost' => Pricing::str($unitCost, 8), 'total_cost' => Pricing::str($unitCost->multipliedBy($n), 8), 'notes' => $notes,
            ]);

            foreach ($req as $r) {
                $m = Material::findOrFail($r['material_id']);
                $m->stock_qty = Pricing::str(Pricing::d($m->stock_qty)->minus(Pricing::d($r['required'])), 4);
                $m->saveQuietly();
                StockMovement::create([
                    'item_type' => Material::class, 'item_id' => $m->id, 'type' => 'producao',
                    'quantity' => Pricing::str(Pricing::d($r['required'])->negated(), 4), 'unit_cost' => $m->average_cost,
                    'balance_after' => $m->stock_qty, 'production_id' => $production->id,
                    'notes' => "Produção de {$production->quantity} × {$product->name}",
                ]);
            }

            $product->stock_qty = Pricing::str(Pricing::d($product->stock_qty)->plus($n), 4);
            $product->saveQuietly();
            StockMovement::create([
                'item_type' => Product::class, 'item_id' => $product->id, 'type' => 'producao',
                'quantity' => Pricing::str($n, 4), 'unit_cost' => Pricing::str($unitCost, 8),
                'balance_after' => $product->stock_qty, 'production_id' => $production->id, 'notes' => $notes,
            ]);

            return $production;
        });
    }
}
