<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinanceEntry;
use App\Models\Product;
use App\Models\Sale;
use App\Services\Sales\InPersonSales;
use App\Services\Store\Reservations;
use App\Support\Pricing;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Vendas presenciais: feitas pessoalmente, fora da loja online. */
class SaleController extends Controller
{
    public function __construct(private InPersonSales $sales) {}

    public function index(Request $request)
    {
        $q = $this->filtered($request);
        $done = (clone $q)->reorder()->where('sales.status', 'concluida');
        $totals = (clone $done)->selectRaw('count(*) as n, coalesce(sum(total), 0) as total, coalesce(sum(cost_total), 0) as cost, coalesce(sum(discount), 0) as discount')->first();
        $items = (int) \App\Models\SaleItem::whereIn('sale_id', (clone $done)->select('sales.id'))->sum('quantity');
        $open = FinanceEntry::whereIn('sale_id', (clone $done)->select('sales.id'))->whereNull('paid_at')->sum('amount');
        $total = Pricing::d($totals->total ?? 0);
        $n = (int) ($totals->n ?? 0);

        return [
            ...$q->withCount('items')->withSum('items as pieces', 'quantity')->orderByDesc('sold_at')->orderByDesc('number')->paginate(50)->toArray(),
            'totals' => [
                'count' => $n,
                'pieces' => $items,
                'total' => Pricing::str($total, 2),
                'discount' => Pricing::str($totals->discount ?? 0, 2),
                'profit' => Pricing::str($total->minus(Pricing::d($totals->cost ?? 0)), 2),
                'average' => $n ? Pricing::str(Pricing::div($total, $n), 2) : '0.00',
                'to_receive' => Pricing::str($open ?: 0, 2),
            ],
        ];
    }

    private function filtered(Request $request): Builder
    {
        $q = Sale::query();
        $date = fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        if ($from = $date($request->query('from'))) {
            $q->where('sold_at', '>=', $from);
        }
        if ($to = $date($request->query('to'))) {
            $q->where('sold_at', '<=', $to);
        }
        if (in_array($s = $request->query('status'), Sale::STATUSES, true)) {
            $q->where('status', $s);
        }
        if ($request->query('payment') === 'a_receber') {
            $q->whereHas('entries', fn ($e) => $e->whereNull('paid_at'));
        }
        if ($s = trim((string) $request->query('search'))) {
            $num = ltrim(preg_replace('/\D/', '', $s), '0');
            $q->where(function ($w) use ($s, $num) {
                $w->where('customer_name', 'ilike', "%{$s}%")->orWhere('place', 'ilike', "%{$s}%")->orWhere('notes', 'ilike', "%{$s}%")
                    ->orWhereHas('items', fn ($i) => $i->where('name', 'ilike', "%{$s}%")->orWhere('sku', 'ilike', "%{$s}%"));
                if ($num !== '' && strlen($num) <= 9) {
                    $w->orWhere('number', (int) $num);
                }
            });
        }

        return $q;
    }

    /**
     * Peças para a tela de nova venda: saldo, quanto está reservado por pedidos
     * da loja aguardando pagamento e se dá para produzir na hora (montada com composição).
     */
    public function catalog(Reservations $reservations)
    {
        $products = Product::withCount('components')->orderBy('name')
            ->get(['id', 'name', 'sku', 'type', 'photo_path', 'sale_price', 'unit_cost', 'stock_qty', 'stock_unit']);
        $reserved = $reservations->for($products->pluck('id'));

        return $products->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'type' => $p->type, 'photo_url' => $p->photo_url,
            'sale_price' => $p->sale_price, 'stock_qty' => $p->stock_qty, 'stock_unit' => $p->stock_unit, 'reserved' => $reserved[$p->id] ?? 0,
            'producible' => $p->type === 'montado' && $p->components_count > 0,
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'sold_at' => ['required', 'date_format:Y-m-d'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.product_id' => ['nullable', 'integer', Owned::exists('products')],
            'items.*.name' => ['nullable', 'required_without:items.*.product_id', 'string', 'max:160'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:10000'],
            'items.*.unit_price' => ['required', 'numeric', 'min:0', 'max:99999999'],
            'items.*.unit_cost' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'discount' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'payment_method' => ['required', Rule::in(array_keys(FinanceEntry::PAYMENT_METHODS))],
            'payment_status' => ['required', Rule::in(['recebido', 'a_receber'])],
            'installments' => ['nullable', 'integer', 'min:1', 'max:24'],
            'first_due_date' => ['nullable', 'required_if:payment_status,a_receber', 'date_format:Y-m-d'],
            'customer_name' => ['nullable', 'string', 'max:120', 'required_if:payment_status,a_receber'],
            'customer_phone' => ['nullable', 'string', 'max:20'],
            'place' => ['nullable', 'string', 'max:80'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], [
            'items.required' => 'Adicione pelo menos uma peça.',
            'items.*.name.required_without' => 'Informe o nome da peça.',
            'customer_name.required_if' => 'Informe quem vai pagar depois.',
            'first_due_date.required_if' => 'Informe quando vence o pagamento.',
        ]);

        return response()->json($this->present($this->sales->register($data)), 201);
    }

    public function show(int $id)
    {
        return $this->present(Sale::with('items', 'entries')->findOrFail($id));
    }

    public function cancel(int $id)
    {
        return $this->present($this->sales->cancel(Sale::findOrFail($id)));
    }

    /** Só vendas canceladas podem ser apagadas (somem da lista). */
    public function destroy(int $id)
    {
        $sale = Sale::findOrFail($id);
        abort_if($sale->status !== 'cancelada', 422, 'Cancele a venda antes de excluir. Assim o estoque e o financeiro são desfeitos.');
        $sale->delete();

        return response()->noContent();
    }

    private function present(Sale $sale): array
    {
        $sale->loadMissing('items.product:id,name,photo_path', 'entries');
        $received = $sale->entries->whereNotNull('paid_at')->reduce(fn ($a, $e) => $a->plus(Pricing::d($e->amount)), Pricing::d(0));

        return [
            ...$sale->toArray(),
            'profit' => Pricing::str(Pricing::d($sale->total)->minus(Pricing::d($sale->cost_total)), 2),
            'received' => Pricing::str($received, 2),
            'items' => $sale->items->map(fn ($i) => [...$i->toArray(), 'photo_url' => $i->product?->photo_url, 'product' => null])->all(),
        ];
    }
}
