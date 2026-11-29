<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Product;
use App\Models\Setting;
use App\Services\ProductPricer;
use App\Services\StockService;
use App\Support\Pricing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ProductController extends Controller
{
    public function __construct(private ProductPricer $pricer) {}

    public function index(Request $request)
    {
        $q = Product::with(['category:id,name'])->withCount('components')->orderBy('name');
        if ($s = $request->query('search')) {
            $q->where(fn ($w) => $w->where('name', 'ilike', "%{$s}%")->orWhere('sku', 'ilike', "%{$s}%"));
        }
        if ($c = $request->query('category_id')) {
            $q->where('category_id', $c);
        }
        if ($t = $request->query('type')) {
            $q->where('type', $t);
        }

        return $q->get();
    }

    private function rules(Request $request, ?int $id = null): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'sku' => ['required', 'string', 'max:60', Rule::unique('products')->where('user_id', auth()->id())->ignore($id)],
            'category_id' => ['nullable', Owned::exists('categories')],
            'description' => ['nullable', 'string', 'max:2000'],
            'type' => ['required', Rule::in(['montado', 'revenda'])],
            'supplier_id' => ['nullable', Owned::exists('suppliers')],
            'pricing_method' => ['nullable', Rule::in(['markup', 'margem'])],
            'profit_rate' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'purchase_cost' => ['nullable', 'numeric', 'min:0'],
            'additional_cost' => ['nullable', 'numeric', 'min:0'],
            'manual_price' => ['nullable', 'numeric', 'min:0'],
            'stock_min' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'components' => ['array'],
            'components.*.material_id' => ['required', Owned::exists('materials')],
            'components.*.quantity' => ['required', 'numeric', 'gt:0'],
            'expense_ids' => ['nullable', 'array'],
            'expense_ids.*' => [Owned::exists('expenses')],
        ];
    }

    private function validateMargin(array $data, Request $request): void
    {
        // Pré-valida a fórmula para devolver uma mensagem clara antes de salvar.
        $expenses = Expense::whereIn('id', $data['expense_ids'] ?? [])->get()->map(fn ($e) => ['mode' => $e->mode, 'value' => $e->value])->all();
        Pricing::price(0.01, $data['pricing_method'], $data['profit_rate'], $expenses, 0, 1, $data['manual_price'] ?? null);
    }

    public function store(Request $request)
    {
        $data = Owned::zeroIfNull($request->validate($this->rules($request)), ['stock_min', 'purchase_cost', 'additional_cost']);
        $settings = Setting::current();
        $data['pricing_method'] ??= $settings->default_method;
        $data['profit_rate'] ??= $settings->default_rate;
        if (! array_key_exists('expense_ids', $data) || $data['expense_ids'] === null) {
            $data['expense_ids'] = Expense::where('is_default', true)->pluck('id')->all();
        }
        $this->validateMargin($data, $request);

        $product = DB::transaction(function () use ($data) {
            $p = Product::create(collect($data)->except(['components', 'expense_ids'])->all());
            $this->syncRelations($p, $data);
            $this->pricer->refresh($p, 'Cadastro');

            return $p;
        });

        return response()->json($this->full($product), 201);
    }

    public function show(Product $product)
    {
        return $this->full($product);
    }

    public function update(Request $request, Product $product)
    {
        $data = Owned::zeroIfNull($request->validate($this->rules($request, $product->id)), ['stock_min', 'purchase_cost', 'additional_cost']);
        $data['pricing_method'] ??= $product->pricing_method;
        $data['profit_rate'] ??= $product->profit_rate;
        if (! array_key_exists('expense_ids', $data)) {
            $data['expense_ids'] = $product->expenses()->pluck('expenses.id')->all();
        }
        $this->validateMargin($data, $request);

        DB::transaction(function () use ($product, $data) {
            $product->update(collect($data)->except(['components', 'expense_ids'])->all());
            $this->syncRelations($product, $data);
            $product->unsetRelation('components')->unsetRelation('expenses');
            $this->pricer->refresh($product, 'Produto alterado');
        });

        return $this->full($product);
    }

    public function destroy(Product $product)
    {
        if ($product->photo_path) {
            Storage::disk('public')->delete($product->photo_path);
        }
        $product->movements()->delete();
        $product->priceHistories()->delete();
        $product->delete();

        return response()->noContent();
    }

    public function photo(Request $request, Product $product)
    {
        $request->validate(['photo' => ['required', 'image', 'max:4096']]);
        if ($product->photo_path) {
            Storage::disk('public')->delete($product->photo_path);
        }
        $product->photo_path = $request->file('photo')->store('products', 'public');
        $product->saveQuietly();

        return $product;
    }

    public function history(Product $product)
    {
        return $product->priceHistories()->latest()->limit(100)->get();
    }

    public function requirements(Request $request, Product $product, StockService $stock)
    {
        $data = $request->validate(['quantity' => ['required', 'numeric', 'gt:0']]);

        return $stock->requirements($product, $data['quantity']);
    }

    private function syncRelations(Product $p, array $data): void
    {
        if (array_key_exists('components', $data)) {
            $p->components()->delete();
            if ($p->type === 'montado') {
                foreach ($data['components'] as $c) {
                    $p->components()->create(['material_id' => $c['material_id'], 'quantity' => $c['quantity']]);
                }
            }
        }
        $p->expenses()->sync($data['expense_ids'] ?? []);
    }

    private function full(Product $product): Product
    {
        $product = $product->fresh(['category', 'supplier', 'expenses', 'components.material.unit']);
        try {
            $product->setAttribute('pricing', Pricing::serialize($this->pricer->compute($product)));
        } catch (\App\Support\PricingException $e) {
            $product->setAttribute('pricing', null);
        }

        return $product;
    }
}
