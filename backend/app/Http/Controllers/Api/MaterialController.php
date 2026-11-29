<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Material;
use App\Models\PriceHistory;
use App\Services\ProductPricer;
use App\Services\StockService;
use App\Support\Pricing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class MaterialController extends Controller
{
    public function __construct(private ProductPricer $pricer, private StockService $stock) {}

    public function index(Request $request)
    {
        $q = Material::with(['category:id,name', 'unit:id,name,abbreviation', 'supplier:id,name'])->orderBy('name');
        if ($s = $request->query('search')) {
            $q->where(fn ($w) => $w->where('name', 'ilike', "%{$s}%")->orWhere('sku', 'ilike', "%{$s}%"));
        }
        if ($c = $request->query('category_id')) {
            $q->where('category_id', $c);
        }
        if ($request->boolean('low_stock')) {
            $q->where('stock_min', '>', 0)->whereColumn('stock_qty', '<=', 'stock_min');
        }

        return $q->get();
    }

    private function rules(Request $request, ?int $id = null): array
    {
        $type = $request->input('calc_type');

        return [
            'name' => ['required', 'string', 'max:120'],
            'sku' => ['required', 'string', 'max:60', Rule::unique('materials')->where('user_id', auth()->id())->ignore($id)],
            'category_id' => ['nullable', Owned::exists('categories')],
            'description' => ['nullable', 'string', 'max:2000'],
            'calc_type' => ['required', Rule::in(Material::CALC_TYPES)],
            'unit_id' => [$type === 'personalizado' ? 'required' : 'nullable', Owned::exists('units')],
            'quantity_purchased' => [in_array($type, ['personalizado'], true) || ($type === 'unidade' && ! $request->filled('unit_cost_input')) ? 'required' : 'nullable', 'numeric', $type === 'personalizado' || ($type === 'unidade' && ! $request->filled('unit_cost_input')) ? 'gt:0' : 'min:0'],
            'purchase_cost' => ['nullable', 'numeric', 'min:0'],
            'cost_per_meter' => [$type === 'metro' ? 'required' : 'nullable', 'numeric', 'min:0'],
            'pack_quantity' => [$type === 'pacote' ? 'required' : 'nullable', 'numeric', 'gt:0'],
            'pack_cost' => [$type === 'pacote' ? 'required' : 'nullable', 'numeric', 'min:0'],
            'unit_cost_input' => ['nullable', 'numeric', 'min:0'],
            'stock_min' => ['nullable', 'numeric', 'min:0'],
            'supplier_id' => ['nullable', Owned::exists('suppliers')],
            'notes' => ['nullable', 'string', 'max:2000'],
            'add_to_stock' => ['boolean'],
        ];
    }

    public function store(Request $request)
    {
        $data = Owned::zeroIfNull($request->validate($this->rules($request)), ['stock_min', 'quantity_purchased']);
        $material = DB::transaction(function () use ($data) {
            $m = new Material(collect($data)->except('add_to_stock')->all());
            $this->fillPurchaseCost($m);
            $m->save();
            PriceHistory::create([
                'user_id' => $m->user_id, 'item_type' => Material::class, 'item_id' => $m->id,
                'new_cost' => $m->unit_cost, 'reason' => 'Cadastro',
            ]);
            if (($data['add_to_stock'] ?? false) && Pricing::d($m->quantity_purchased)->isPositive()) {
                $m->average_cost = 0; // a entrada define o custo médio
                $m->saveQuietly();
                $this->stock->move($m, 'entrada', $m->purchasedInConsumptionUnits(), $m->unit_cost, 'Estoque inicial do cadastro');
            }

            return $m;
        });

        return response()->json($material->fresh(['category', 'unit', 'supplier']), 201);
    }

    public function show(Material $material)
    {
        return $material->load(['category', 'unit', 'supplier', 'priceHistories' => fn ($q) => $q->latest()->limit(50)])
            ->setAttribute('used_in', $material->components()->with('product:id,name,sku')->get()->pluck('product'));
    }

    public function update(Request $request, Material $material)
    {
        $data = Owned::zeroIfNull($request->validate($this->rules($request, $material->id)), ['stock_min', 'quantity_purchased']);
        $oldCost = $material->unit_cost;
        $material->fill(collect($data)->except('add_to_stock')->all());
        $this->fillPurchaseCost($material);
        $material->save();
        $affected = 0;
        if (! Pricing::d($oldCost)->isEqualTo(Pricing::d($material->unit_cost))) {
            PriceHistory::create([
                'user_id' => $material->user_id, 'item_type' => Material::class, 'item_id' => $material->id,
                'old_cost' => $oldCost, 'new_cost' => $material->unit_cost, 'reason' => 'Custo alterado no cadastro',
            ]);
            $affected = $this->pricer->refreshProductsUsing($material);
        }

        return $material->fresh(['category', 'unit', 'supplier'])->setAttribute('products_recalculated', $affected);
    }

    public function destroy(Material $material)
    {
        if ($material->components()->exists()) {
            return response()->json(['message' => 'Este material é usado na composição de produtos. Remova-o das composições antes de excluir.'], 409);
        }
        if ($material->photo_path) {
            Storage::disk('public')->delete($material->photo_path);
        }
        $material->movements()->delete();
        $material->priceHistories()->delete();
        $material->delete();

        return response()->noContent();
    }

    public function photo(Request $request, Material $material)
    {
        $request->validate(['photo' => ['required', 'image', 'max:4096']]);
        if ($material->photo_path) {
            Storage::disk('public')->delete($material->photo_path);
        }
        $material->photo_path = $request->file('photo')->store('materials', 'public');
        $material->saveQuietly();

        return $material;
    }

    /** Preenche o custo total de compra quando não informado. */
    private function fillPurchaseCost(Material $m): void
    {
        if ($m->purchase_cost !== null && $m->purchase_cost !== '' && ! Pricing::d($m->purchase_cost)->isZero()) {
            return;
        }
        $q = Pricing::d($m->quantity_purchased);
        $m->purchase_cost = Pricing::str(match ($m->calc_type) {
            'metro' => $q->multipliedBy(Pricing::d($m->cost_per_meter)),
            'pacote' => $q->multipliedBy(Pricing::d($m->pack_cost)),
            'unidade' => $q->multipliedBy(Pricing::d($m->unit_cost_input)),
            default => Pricing::d(0),
        }, 4);
    }
}
