<?php

namespace Tests\Feature;

use App\Models\FinanceEntry;
use App\Models\Product;
use App\Models\Sale;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SaleTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 7)->setTime(10, 0));
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Sanctum::actingAs($this->owner);
    }

    private function product(string $sku, float $cost, float $price, int $stock): Product
    {
        $id = $this->postJson('/api/products', [
            'name' => "Peça $sku", 'sku' => $sku, 'type' => 'revenda', 'purchase_cost' => $cost, 'pricing_method' => 'markup', 'profit_rate' => 100,
            'manual_price' => $price, 'expense_ids' => [],
        ])->assertCreated()->json('id');
        Product::whereKey($id)->update(['stock_qty' => $stock]);

        return Product::findOrFail($id);
    }

    public function test_venda_recebida_baixa_estoque_e_vira_receita(): void
    {
        $colar = $this->product('COL-1', 20, 69.90, 5);
        $brinco = $this->product('BRI-1', 10, 39.90, 1);

        $sale = $this->postJson('/api/sales', [
            'sold_at' => '2026-12-06', 'place' => 'Feira de domingo', 'customer_name' => 'Ana',
            'items' => [
                ['product_id' => $colar->id, 'quantity' => 2, 'unit_price' => 69.90],
                ['product_id' => $brinco->id, 'quantity' => 3, 'unit_price' => 35],   // só 1 no estoque
                ['name' => 'Chaveiro avulso', 'quantity' => 1, 'unit_price' => 15, 'unit_cost' => 4],
            ],
            'discount' => 9.80, 'payment_method' => 'pix', 'payment_status' => 'recebido',
        ])->assertCreated()->json();

        $this->assertSame('V-0001', $sale['code']);
        $this->assertSame('259.80', $sale['subtotal']);
        $this->assertSame('250.00', $sale['total']);
        $this->assertSame('250.00', $sale['received']);
        $this->assertSame('176.00', $sale['profit']); // 250 − (2×20 + 3×10 + 4)
        $this->assertSame('3.0000', (string) $colar->fresh()->stock_qty);
        $this->assertSame('0.0000', (string) $brinco->fresh()->stock_qty);
        $this->assertSame(1, $sale['items'][1]['stock_deducted_qty']);
        $this->assertSame(2, $colar->fresh()->sold_count);
        $this->assertSame('Venda presencial V-0001', StockMovement::where('item_id', $colar->id)->where('type', 'saida')->value('notes'));

        $entry = FinanceEntry::sole();
        $this->assertSame('receita', $entry->kind);
        $this->assertSame('250.00', (string) $entry->amount);
        $this->assertSame('pago', $entry->status);
        $this->assertSame('2026-12-06', $entry->paid_at->toDateString());
        $this->assertSame('Vendas fora da loja', $entry->category->name);
        $this->assertSame('venda', $entry->source);

        // Não dá para editar nem apagar no Financeiro.
        $this->putJson("/api/finance/entries/{$entry->id}", ['description' => 'x', 'amount' => 1, 'due_date' => '2026-12-06'])->assertStatus(422);
        $this->deleteJson("/api/finance/entries/{$entry->id}")->assertStatus(422);

        $s = $this->getJson('/api/finance/summary?from=2026-12-01&to=2026-12-31')->json('cards');
        $this->assertSame('250.00', $s['received']);
        $this->assertSame('250.00', $s['in_person_sales']);
        $this->assertSame(1, $s['in_person_count']);

        $list = $this->getJson('/api/sales?from=2026-12-01&to=2026-12-31')->assertOk()->json();
        $this->assertSame(1, $list['total']);
        $this->assertSame('250.00', $list['totals']['total']);
        $this->assertSame(6, $list['totals']['pieces']);
        $this->assertSame('176.00', $list['totals']['profit']);
        $this->assertSame(1, $this->getJson('/api/sales?search=chaveiro')->json('total'));
        $this->assertSame(1, $this->getJson('/api/sales?search=V-0001')->json('total'));
        $this->assertSame(0, $this->getJson('/api/sales?search=Bruna')->json('total'));

        // Cancelar devolve o estoque e tira a receita.
        $this->postJson("/api/sales/{$sale['id']}/cancel")->assertOk()->assertJsonPath('status', 'cancelada');
        $this->assertSame('5.0000', (string) $colar->fresh()->stock_qty);
        $this->assertSame('1.0000', (string) $brinco->fresh()->stock_qty);
        $this->assertSame(0, $colar->fresh()->sold_count);
        $this->assertSame(0, FinanceEntry::count());
        $this->assertSame('0.00', $this->getJson('/api/sales?from=2026-12-01&to=2026-12-31')->json('totals.total'));

        // Cancelar de novo não devolve o estoque duas vezes.
        $this->postJson("/api/sales/{$sale['id']}/cancel")->assertOk();
        $this->assertSame('5.0000', (string) $colar->fresh()->stock_qty);
        $this->deleteJson("/api/sales/{$sale['id']}")->assertNoContent();
        $this->assertSame(0, Sale::count());
    }

    public function test_venda_a_prazo_gera_parcelas_a_receber(): void
    {
        $p = $this->product('ANE-1', 15, 100, 3);
        $sale = $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'customer_name' => 'Bruna', 'customer_phone' => '31999998888',
            'items' => [['product_id' => $p->id, 'quantity' => 1, 'unit_price' => 100]],
            'payment_method' => 'pix', 'payment_status' => 'a_receber', 'installments' => 3, 'first_due_date' => '2027-01-10',
        ])->assertCreated()->json();
        $this->assertSame('0.00', $sale['received']);
        $parts = FinanceEntry::orderBy('installment')->get();
        $this->assertSame(['33.34', '33.33', '33.33'], $parts->pluck('amount')->all());
        $this->assertSame(['2027-01-10', '2027-02-10', '2027-03-10'], $parts->map(fn ($e) => $e->due_date->toDateString())->all());
        $this->assertSame('Venda V-0001 · Bruna (2/3)', $parts[1]->description);
        $this->assertTrue($parts->every(fn ($e) => $e->paid_at === null));

        // Parcelas da venda podem ser marcadas como recebidas no Financeiro.
        $this->postJson("/api/finance/entries/{$parts[0]->id}/pay", ['paid_at' => '2027-01-10'])->assertOk();
        $this->assertSame('33.34', $this->getJson("/api/sales/{$sale['id']}")->json('received'));
        $this->assertSame('66.66', $this->getJson('/api/sales?from=2026-12-01&to=2026-12-31')->json('totals.to_receive'));
        $this->assertSame(1, $this->getJson('/api/sales?payment=a_receber')->json('total'));

        // Fiado precisa do nome de quem vai pagar.
        $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['name' => 'X', 'quantity' => 1, 'unit_price' => 10]],
            'payment_method' => 'dinheiro', 'payment_status' => 'a_receber', 'first_due_date' => '2026-12-20',
        ])->assertStatus(422)->assertJsonValidationErrors('customer_name');

        $this->assertSame(2, $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['name' => 'X', 'quantity' => 1, 'unit_price' => 10]],
            'payment_method' => 'dinheiro', 'payment_status' => 'recebido',
        ])->assertCreated()->json('number'));
    }

    public function test_validacoes_e_isolamento_entre_contas(): void
    {
        $p = $this->product('PUL-1', 10, 50, 2);
        $this->postJson('/api/sales', ['sold_at' => '2026-12-07', 'items' => [], 'payment_method' => 'pix', 'payment_status' => 'recebido'])
            ->assertStatus(422)->assertJsonValidationErrors('items');
        $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['product_id' => $p->id, 'quantity' => 1, 'unit_price' => 50]], 'discount' => 60,
            'payment_method' => 'pix', 'payment_status' => 'recebido',
        ])->assertStatus(422)->assertJsonValidationErrors('discount');
        $this->assertSame('2.0000', (string) $p->fresh()->stock_qty);
        $this->assertSame(0, FinanceEntry::count());

        $id = $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['product_id' => $p->id, 'quantity' => 1, 'unit_price' => 50]],
            'payment_method' => 'pix', 'payment_status' => 'recebido',
        ])->assertCreated()->json('id');
        $this->deleteJson("/api/sales/{$id}")->assertStatus(422);

        $other = User::factory()->create();
        app(AccountSetup::class)->run($other);
        Sanctum::actingAs($other);
        $this->getJson("/api/sales/{$id}")->assertNotFound();
        $this->assertSame(0, $this->getJson('/api/sales')->json('total'));
        $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['product_id' => $p->id, 'quantity' => 1, 'unit_price' => 50]],
            'payment_method' => 'pix', 'payment_status' => 'recebido',
        ])->assertStatus(422)->assertJsonValidationErrors('items.0.product_id');
        // Numeração é por conta.
        $this->assertSame('V-0001', $this->postJson('/api/sales', [
            'sold_at' => '2026-12-07', 'items' => [['name' => 'Brinco', 'quantity' => 1, 'unit_price' => 20]],
            'payment_method' => 'dinheiro', 'payment_status' => 'recebido',
        ])->assertCreated()->json('code'));
    }
}
