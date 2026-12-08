<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\PriceHistory;
use App\Models\Product;
use App\Models\Setting;
use App\Services\ProductPricer;
use App\Services\StockService;
use App\Support\Pricing;
use App\Support\StockUnit;
use Illuminate\Validation\ValidationException;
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
            'stock_unit' => ['sometimes', 'required', Rule::in(StockUnit::codes())],
            'notes' => ['nullable', 'string', 'max:2000'],
            'components' => ['array'],
            'components.*.material_id' => ['required', Owned::exists('materials')],
            'components.*.quantity' => ['required', 'numeric', 'gt:0'],
            'expense_ids' => ['nullable', 'array'],
            'expense_ids.*' => [Owned::exists('expenses')],
            // Loja virtual
            'slug' => ['nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('products')->where('user_id', auth()->id())->ignore($id)],
            'store_active' => ['sometimes', 'boolean'],
            'featured' => ['sometimes', 'boolean'],
            'allow_preorder' => ['sometimes', 'boolean'],
            'promo_price' => ['nullable', 'numeric', 'gt:0', 'max:9999999'],
            'promo_starts_at' => ['nullable', 'date'],
            'promo_ends_at' => ['nullable', 'date', 'after_or_equal:promo_starts_at'],
            'material_finish' => ['nullable', 'string', 'max:200'],
            'dimensions' => ['nullable', 'string', 'max:200'],
            'weight_grams' => ['nullable', 'numeric', 'min:0', 'max:99999'],
            'warranty' => ['nullable', 'string', 'max:255'],
            'seo_title' => ['nullable', 'string', 'max:160'],
            'seo_description' => ['nullable', 'string', 'max:320'],
        ];
    }

    private function validateMargin(array $data, Request $request): void
    {
        // Pré-valida a fórmula para devolver uma mensagem clara antes de salvar.
        $expenses = Expense::whereIn('id', $data['expense_ids'] ?? [])->get()->map(fn ($e) => ['mode' => $e->mode, 'value' => $e->value])->all();
        Pricing::price(0.01, $data['pricing_method'], $data['profit_rate'], $expenses, 0, 1, $data['manual_price'] ?? null);
    }

    /** Mínimo e saldo inicial precisam combinar com a unidade (sem arredondar). */
    private function checkUnit(array $data, ?Product $product = null): void
    {
        $unit = $data['stock_unit'] ?? $product?->stock_unit ?? StockUnit::DEFAULT;
        StockUnit::check($unit, $data['stock_min'] ?? 0, 'stock_min');
        if (array_key_exists('initial_stock', $data)) {
            StockUnit::check($unit, $data['initial_stock'] ?? 0, 'initial_stock');
        }
        // Trocar para uma unidade inteira com saldo fracionado deixaria o saldo incoerente.
        if ($product && StockUnit::problem($unit, $product->stock_qty)) {
            throw ValidationException::withMessages(['stock_unit' => 'O saldo atual ('.rtrim(rtrim((string) $product->stock_qty, '0'), '.')." {$product->stock_unit}) tem fração e {$unit} só aceita quantidades inteiras. Ajuste o saldo antes de trocar a unidade."]);
        }
    }

    public function store(Request $request)
    {
        $rules = $this->rules($request) + ['initial_stock' => ['nullable', 'numeric', 'min:0', 'max:9999999999']];
        $data = Owned::zeroIfNull($request->validate($rules), ['stock_min', 'purchase_cost', 'additional_cost']);
        $this->checkUnit($data);
        $settings = Setting::current();
        $data['pricing_method'] ??= $settings->default_method;
        $data['profit_rate'] ??= $settings->default_rate;
        if (! array_key_exists('expense_ids', $data) || $data['expense_ids'] === null) {
            $data['expense_ids'] = Expense::where('is_default', true)->pluck('id')->all();
        }
        $this->validateMargin($data, $request);

        $product = DB::transaction(function () use ($data) {
            $p = Product::create(collect($data)->except(['components', 'expense_ids', 'initial_stock'])->all());
            $this->syncRelations($p, $data);
            $this->pricer->refresh($p, 'Cadastro');
            // Quantidade informada no cadastro entra como movimentação, para ficar no histórico.
            if (Pricing::d($data['initial_stock'] ?? 0)->isPositive()) {
                app(StockService::class)->move($p->refresh(), 'entrada', $data['initial_stock'], null, 'Estoque inicial do cadastro');
            }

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
        $this->checkUnit($data, $product);
        $data['pricing_method'] ??= $product->pricing_method;
        $data['profit_rate'] ??= $product->profit_rate;
        if (! array_key_exists('expense_ids', $data)) {
            $data['expense_ids'] = $product->expenses()->pluck('expenses.id')->all();
        }
        $this->validateMargin($data, $request);

        DB::transaction(function () use ($product, $data) {
            $oldPromo = $product->promo_price;
            $product->update(collect($data)->except(['components', 'expense_ids'])->all());
            $this->logPromoChange($product, $oldPromo);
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
        foreach ($product->images as $img) {
            Storage::disk('public')->delete($img->path);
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

    /** Galeria da loja: envia até 8 fotos por vez. */
    public function addImages(Request $request, Product $product)
    {
        $request->validate([
            'images' => ['required', 'array', 'min:1', 'max:8'],
            'images.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:4096'],
        ]);
        abort_if($product->images()->count() + count($request->file('images')) > 20, 422, 'Limite de 20 fotos por produto.');
        $next = (int) $product->images()->max('position') + 1;
        foreach ($request->file('images') as $file) {
            $product->images()->create(['path' => $file->store('products/gallery', 'public'), 'position' => $next++, 'alt' => $product->name]);
        }

        return $product->images()->get();
    }

    public function updateImage(Request $request, Product $product, int $image)
    {
        $img = $product->images()->findOrFail($image);
        $img->update($request->validate([
            'alt' => ['nullable', 'string', 'max:200'],
            'position' => ['sometimes', 'integer', 'min:0', 'max:1000'],
        ]));

        return $product->images()->get();
    }

    public function deleteImage(Product $product, int $image)
    {
        $img = $product->images()->findOrFail($image);
        Storage::disk('public')->delete($img->path);
        $img->delete();

        return $product->images()->get();
    }

    /** Mudança de preço promocional entra no histórico de preços. */
    private function logPromoChange(Product $product, mixed $old): void
    {
        $new = $product->promo_price;
        $same = ($old === null && $new === null) || ($old !== null && $new !== null && Pricing::d($old)->isEqualTo(Pricing::d($new)));
        if ($same) {
            return;
        }
        PriceHistory::create([
            'user_id' => $product->user_id,
            'item_type' => Product::class,
            'item_id' => $product->id,
            'old_price' => $old,
            'new_price' => $new,
            'reason' => $new === null ? 'Promoção da loja encerrada' : 'Preço promocional da loja',
        ]);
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
        $product = $product->fresh(['category', 'supplier', 'expenses', 'components.material.unit', 'images']);
        try {
            $product->setAttribute('pricing', Pricing::serialize($this->pricer->compute($product)));
        } catch (\App\Support\PricingException $e) {
            $product->setAttribute('pricing', null);
        }
        $product->setAttribute('store_visibility', app(\App\Services\StoreContext::class)->visibility($product));

        return $product;
    }
}
