<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\Material;
use App\Models\Product;
use App\Models\Production;
use App\Models\StockMovement;
use App\Services\StockService;
use App\Services\Store\Reservations;
use App\Support\Pricing;
use Brick\Math\RoundingMode;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class StockController extends Controller
{
    public function __construct(private StockService $stock) {}

    private const TYPES = ['material' => Material::class, 'produto' => Product::class];

    public function movements(Request $request)
    {
        $q = StockMovement::with(['item' => fn ($m) => $m->constrain([
            Product::class => fn ($p) => $p->select('id', 'name', 'sku', 'photo_path', 'stock_unit'),
            Material::class => fn ($p) => $p->select('id', 'name', 'sku', 'photo_path', 'calc_type', 'unit_id')->with('unit:id,abbreviation'),
        ])])->latest('id');
        if ($t = $request->query('item_type')) {
            $q->where('item_type', self::TYPES[$t] ?? '-');
        }
        if ($id = $request->query('item_id')) {
            $q->where('item_id', $id);
        }
        if ($type = $request->query('type')) {
            $q->where('type', $type);
        }
        // Busca pelo nome ou código (SKU) da peça/material movimentado.
        if ($s = trim((string) $request->query('search'))) {
            $like = '%'.mb_strtolower($s).'%';
            $q->whereHasMorph('item', array_values(self::TYPES), fn ($w) => $w
                ->whereRaw('LOWER(name) LIKE ?', [$like])->orWhereRaw('LOWER(sku) LIKE ?', [$like]));
        }
        if ($from = $request->query('from')) {
            $q->whereDate('created_at', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $q->whereDate('created_at', '<=', $to);
        }

        $page = $q->paginate(min((int) $request->query('per_page', 50), 200));
        // Unidade do item junto da quantidade (produto: UN, KG...; material: un, cm...).
        $page->getCollection()->each(fn (StockMovement $mv) => $mv->setAttribute('unit', match (true) {
            $mv->item instanceof Product => $mv->item->stock_unit,
            $mv->item instanceof Material => $mv->item->consumption_unit,
            default => null,
        }));

        return $page;
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'item_type' => ['required', Rule::in(array_keys(self::TYPES))],
            'item_id' => ['required', 'integer'],
            'type' => ['required', Rule::in(['entrada', 'saida', 'perda', 'ajuste'])],
            'quantity' => ['required', 'numeric', 'min:0'],
            'unit_cost' => ['nullable', 'numeric', 'min:0'],
            // Justificativa obrigatória para tirar ou corrigir estoque à mão.
            'notes' => ['nullable', 'required_unless:type,entrada', 'string', 'max:1000'],
            'add_expense' => ['boolean'],
        ], ['notes.required_unless' => 'Informe a justificativa da movimentação.']);
        $item = (self::TYPES[$data['item_type']])::findOrFail($data['item_id']);

        return DB::transaction(function () use ($data, $item) {
            $mv = $this->stock->move($item, $data['type'], $data['quantity'], $data['unit_cost'] ?? null, $data['notes'] ?? null);
            // Compra de material pode virar despesa paga no Financeiro.
            if (($data['add_expense'] ?? false) && $data['type'] === 'entrada' && $item instanceof Material) {
                $amount = Pricing::d($data['quantity'])->multipliedBy(Pricing::d($data['unit_cost'] ?? $item->unit_cost))->toScale(2, RoundingMode::HalfUp);
                if ($amount->isPositive()) {
                    FinanceEntry::create([
                        'kind' => 'despesa', 'description' => "Compra de {$item->name}",
                        'category_id' => FinanceCategory::system(auth()->id(), 'despesa', 'Compra de materiais')->id,
                        'amount' => (string) $amount, 'due_date' => today()->toDateString(), 'paid_at' => today()->toDateString(),
                        'contact' => $item->supplier?->name, 'notes' => $data['notes'] ?? null, 'source' => 'estoque',
                    ]);
                }
            }

            return response()->json($mv->load('item:id,name,sku'), 201);
        });
    }

    public function produce(Request $request)
    {
        $data = $request->validate([
            'product_id' => ['required', Owned::exists('products')],
            'quantity' => ['required', 'numeric', 'gt:0'],
            'allow_negative' => ['boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $production = $this->stock->produce(Product::findOrFail($data['product_id']), $data['quantity'], $data['allow_negative'] ?? false, $data['notes'] ?? null);

        return response()->json($production->load('product:id,name,sku', 'movements.item:id,name'), 201);
    }

    public function productions(Request $request)
    {
        return Production::with('product:id,name,sku')->latest('id')->paginate(50);
    }

    public function alerts()
    {
        return [
            'materials' => Material::where('stock_min', '>', 0)->whereColumn('stock_qty', '<=', 'stock_min')->orderBy('name')->get(),
            'products' => Product::where('stock_min', '>', 0)->whereColumn('stock_qty', '<=', 'stock_min')->orderBy('name')->get(),
        ];
    }

    /**
     * Saldos de materiais e produtos. Cada produto traz também quanto está
     * reservado por pedidos da loja aguardando pagamento e o disponível.
     */
    public function overview(Reservations $reservations)
    {
        $products = Product::with('category:id,name')->orderBy('name')->get();
        $reserved = $reservations->for($products->pluck('id'));
        $products->each(function (Product $p) use ($reserved) {
            $r = $reserved[$p->id] ?? 0;
            $p->setAttribute('reserved', $r);
            $p->setAttribute('available', max(0, (int) floor((float) $p->stock_qty) - $r));
        });

        return [
            'materials' => Material::with('unit:id,abbreviation', 'category:id,name')->orderBy('name')->get(),
            'products' => $products,
        ];
    }
}
