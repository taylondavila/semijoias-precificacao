<?php

namespace App\Services\Sales;

use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Services\StockService;
use App\Support\Pricing;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Vendas feitas pessoalmente. Registrar baixa o estoque dos produtos (até o
 * saldo que houver) e lança a receita no Financeiro: recebida na hora ou
 * em parcelas a receber. Cancelar devolve o estoque e tira as receitas.
 */
class InPersonSales
{
    public const CATEGORY = 'Vendas fora da loja';

    public function __construct(private StockService $stock) {}

    /**
     * @param  array{sold_at:string, items:array<int, array{product_id?:int|null, name?:string|null, quantity:int, unit_price:mixed, unit_cost?:mixed}>,
     *               discount?:mixed, payment_method:string, payment_status:string, installments?:int|null, first_due_date?:string|null,
     *               customer_name?:string|null, customer_phone?:string|null, place?:string|null, notes?:string|null}  $data
     */
    public function register(array $data): Sale
    {
        return DB::transaction(function () use ($data) {
            $userId = (int) auth()->id();
            // Trava a conta para o número sequencial não repetir em vendas simultâneas.
            DB::table('users')->where('id', $userId)->lockForUpdate()->first();
            $number = (int) Sale::max('number') + 1;

            $products = Product::whereIn('id', collect($data['items'])->pluck('product_id')->filter())->get()->keyBy('id');
            $subtotal = BigDecimal::zero();
            $cost = BigDecimal::zero();
            $lines = [];
            foreach ($data['items'] as $i => $it) {
                $p = ! empty($it['product_id']) ? $products->get($it['product_id']) : null;
                $name = trim((string) ($it['name'] ?? '')) ?: $p?->name;
                if (! $name) {
                    throw ValidationException::withMessages(["items.$i.name" => 'Informe o nome da peça.']);
                }
                $qty = (int) $it['quantity'];
                $price = Pricing::d($it['unit_price'])->toScale(2, RoundingMode::HalfUp);
                $unitCost = isset($it['unit_cost']) && $it['unit_cost'] !== '' ? Pricing::d($it['unit_cost']) : Pricing::d($p?->unit_cost ?? 0);
                $line = $price->multipliedBy($qty);
                $subtotal = $subtotal->plus($line);
                $cost = $cost->plus($unitCost->multipliedBy($qty));
                $lines[] = ['product' => $p, 'name' => $name, 'sku' => $p?->sku, 'quantity' => $qty, 'unit_price' => (string) $price,
                    'unit_cost' => Pricing::str($unitCost, 4), 'total' => (string) $line];
            }

            $discount = Pricing::d($data['discount'] ?? 0)->toScale(2, RoundingMode::HalfUp);
            if ($discount->isGreaterThan($subtotal)) {
                throw ValidationException::withMessages(['discount' => 'O desconto não pode ser maior que o valor das peças.']);
            }
            $total = $subtotal->minus($discount);
            $received = $data['payment_status'] === 'recebido';
            $n = $received ? 1 : max(1, (int) ($data['installments'] ?? 1));

            $sale = Sale::create([
                'number' => $number, 'sold_at' => $data['sold_at'], 'status' => 'concluida',
                'customer_name' => $data['customer_name'] ?? null, 'customer_phone' => $data['customer_phone'] ?? null,
                'place' => $data['place'] ?? null, 'notes' => $data['notes'] ?? null,
                'subtotal' => (string) $subtotal, 'discount' => (string) $discount, 'total' => (string) $total, 'cost_total' => Pricing::str($cost, 4),
                'payment_method' => $data['payment_method'], 'payment_status' => $received ? 'recebido' : 'a_receber', 'installments' => $n,
            ]);

            foreach ($lines as $l) {
                $p = $l['product'];
                $taken = 0;
                $produced = 0;
                if ($p) {
                    $available = $this->available($p);
                    // Peça montada sem estoque suficiente: produz o que falta na hora (baixa os materiais da composição).
                    if ($available < $l['quantity'] && $this->producible($p)) {
                        $missing = $l['quantity'] - $available;
                        try {
                            $this->stock->produce($p, $missing, false, "Produzida na venda presencial {$sale->code}");
                            $produced = $missing;
                        } catch (ValidationException) {
                            // Faltam materiais: vende só o que havia pronto (a tela avisa antes).
                        }
                        $available = $this->available($p);
                    }
                    // Baixa o que houver em estoque (a venda nunca deixa o saldo negativo).
                    $taken = min($l['quantity'], $available);
                    if ($taken > 0) {
                        $this->stock->move($p, 'saida', $taken, null, "Venda presencial {$sale->code}");
                    }
                    Product::whereKey($p->id)->increment('sold_count', $l['quantity']);
                }
                SaleItem::create([...array_diff_key($l, ['product' => 1]), 'sale_id' => $sale->id, 'product_id' => $p?->id, 'stock_deducted_qty' => $taken, 'produced_qty' => $produced]);
            }

            if ($total->isPositive()) {
                $this->revenue($sale, $total, $n, $received ? $data['sold_at'] : ($data['first_due_date'] ?? $data['sold_at']), $received);
            }

            return $sale->load('items', 'entries');
        });
    }

    private function available(Product $p): int
    {
        return max(0, (int) floor((float) Product::whereKey($p->id)->lockForUpdate()->value('stock_qty')));
    }

    private function producible(Product $p): bool
    {
        return $p->type === 'montado' && $p->components()->exists();
    }

    /** Receita no Financeiro: uma recebida, ou N parcelas em aberto (a diferença de centavos fica na 1ª). */
    private function revenue(Sale $sale, BigDecimal $total, int $n, string $firstDue, bool $received): void
    {
        $category = FinanceCategory::system($sale->user_id, 'receita', self::CATEGORY)->id;
        $who = $sale->customer_name ? " · {$sale->customer_name}" : '';
        $part = $total->dividedBy($n, 2, RoundingMode::Down);
        $first = $total->minus($part->multipliedBy($n - 1));
        $due = Carbon::parse($firstDue);
        $series = $n > 1 ? (string) \Illuminate\Support\Str::uuid() : null;
        for ($i = 0; $i < $n; $i++) {
            FinanceEntry::create([
                'kind' => 'receita', 'description' => "Venda {$sale->code}{$who}".($n > 1 ? ' ('.($i + 1)."/{$n})" : ''),
                'category_id' => $category, 'amount' => (string) ($i === 0 ? $first : $part),
                'due_date' => $due->copy()->addMonthsNoOverflow($i)->toDateString(),
                'paid_at' => $received ? $sale->sold_at->toDateString() : null,
                'payment_method' => $sale->payment_method, 'contact' => $sale->customer_name, 'notes' => $sale->place,
                'series_id' => $series, 'installment' => $n > 1 ? $i + 1 : null, 'installments' => $n > 1 ? $n : null,
                'sale_id' => $sale->id, 'source' => 'venda', 'user_id' => $sale->user_id,
            ]);
        }
    }

    public function cancel(Sale $sale): Sale
    {
        return DB::transaction(function () use ($sale) {
            $sale = Sale::lockForUpdate()->findOrFail($sale->id);
            if ($sale->status === 'cancelada') {
                return $sale->load('items', 'entries');
            }
            foreach ($sale->items as $item) {
                $p = $item->product_id ? Product::find($item->product_id) : null;
                if (! $p) {
                    continue;
                }
                if ($item->stock_deducted_qty > 0) {
                    $this->stock->move($p, 'entrada', $item->stock_deducted_qty, $item->unit_cost, "Estorno · venda presencial {$sale->code} cancelada");
                }
                $item->update(['stock_deducted_qty' => 0]);
                Product::whereKey($p->id)->where('sold_count', '>=', $item->quantity)->decrement('sold_count', $item->quantity);
            }
            $sale->entries()->delete();
            $sale->update(['status' => 'cancelada', 'cancelled_at' => now()]);

            return $sale->load('items', 'entries');
        });
    }
}
