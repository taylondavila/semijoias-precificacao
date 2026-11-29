<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Services\ProductPricer;
use App\Support\Pricing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PriceTableController extends Controller
{
    private const SORTS = ['name' => 'name', 'sku' => 'sku', 'cost' => 'unit_cost', 'price' => 'sale_price', 'profit' => 'unit_profit', 'margin' => 'real_margin'];

    private function query(Request $request)
    {
        $q = Product::with('category:id,name');
        if ($s = $request->query('search')) {
            $q->where(fn ($w) => $w->where('name', 'ilike', "%{$s}%")->orWhere('sku', 'ilike', "%{$s}%"));
        }
        if ($c = $request->query('category_id')) {
            $q->where('category_id', $c);
        }
        $sort = self::SORTS[$request->query('sort', 'name')] ?? 'name';
        $dir = $request->query('dir') === 'desc' ? 'desc' : 'asc';

        return $q->orderByRaw("{$sort} {$dir} NULLS LAST")->orderBy('id');
    }

    public function index(Request $request)
    {
        return $this->query($request)->get(['id', 'name', 'sku', 'category_id', 'photo_path', 'type', 'pricing_method', 'profit_rate', 'manual_price', 'unit_cost', 'sale_price', 'unit_profit', 'real_margin', 'pricing_error']);
    }

    public function export(Request $request): StreamedResponse
    {
        $rows = $this->query($request)->get();

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // BOM para o Excel reconhecer UTF-8
            $br = fn ($v) => $v === null ? '' : number_format((float) (string) Pricing::round2($v), 2, ',', '.');
            fputcsv($out, ['Produto', 'SKU', 'Categoria', 'Custo unitário', 'Preço de venda', 'Lucro por unidade', 'Margem (%)', 'Método', 'Taxa (%)'], ';');
            foreach ($rows as $p) {
                fputcsv($out, [
                    $p->name, $p->sku, $p->category?->name, $br($p->unit_cost), $br($p->sale_price), $br($p->unit_profit),
                    $br($p->real_margin), $p->manual_price !== null ? 'manual' : $p->pricing_method, $br($p->profit_rate),
                ], ';');
            }
            fclose($out);
        }, 'tabela-de-precos-'.now()->format('Y-m-d').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** Atualização em massa do método/taxa de lucro. */
    public function bulkUpdate(Request $request, ProductPricer $pricer)
    {
        $data = $request->validate([
            'product_ids' => ['nullable', 'array'],
            'product_ids.*' => [Owned::exists('products')],
            'category_id' => ['nullable', Owned::exists('categories')],
            'method' => ['required', Rule::in(['markup', 'margem'])],
            'rate' => ['required', 'numeric', 'min:0', $request->input('method') === 'margem' ? 'lt:100' : 'max:100000'],
            'clear_manual_price' => ['boolean'],
        ]);
        $q = Product::query();
        if (! empty($data['product_ids'])) {
            $q->whereIn('id', $data['product_ids']);
        } elseif (! empty($data['category_id'])) {
            $q->where('category_id', $data['category_id']);
        }
        $products = $q->get();

        $errors = [];
        DB::transaction(function () use ($products, $data, $pricer, &$errors) {
            foreach ($products as $p) {
                $p->pricing_method = $data['method'];
                $p->profit_rate = $data['rate'];
                if ($data['clear_manual_price'] ?? false) {
                    $p->manual_price = null;
                }
                $pricer->refresh($p, 'Atualização em massa da margem');
                if ($p->pricing_error) {
                    $errors[] = ['id' => $p->id, 'name' => $p->name, 'error' => $p->pricing_error];
                }
            }
        });

        return ['updated' => $products->count(), 'errors' => $errors];
    }
}
