<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Unidade de medida do produto, quantidades decimais, justificativa e responsável nas movimentações. */
class StockUnitTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create(['name' => 'Taylon']);
        app(AccountSetup::class)->run($this->owner);
        Sanctum::actingAs($this->owner);
    }

    private function product(array $extra = []): array
    {
        return $this->postJson('/api/products', [
            'name' => 'Fio de nylon', 'sku' => 'FIO-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 10, 'pricing_method' => 'markup', 'profit_rate' => 100,
            'expense_ids' => [],
        ] + $extra)->assertCreated()->json();
    }

    private function move(int $id, string $type, $qty, ?string $notes = 'Conferência')
    {
        return $this->postJson('/api/stock/movements', ['item_type' => 'produto', 'item_id' => $id, 'type' => $type, 'quantity' => $qty, 'notes' => $notes]);
    }

    public function test_produto_sem_unidade_fica_em_un_e_nao_aceita_fracao(): void
    {
        $p = $this->product();
        $this->assertSame('UN', $p['stock_unit']);

        $this->move($p['id'], 'entrada', 10)->assertCreated();
        $this->move($p['id'], 'entrada', 1.5)->assertStatus(422)->assertJsonValidationErrors('quantity');
        $this->move($p['id'], 'saida', 0.5)->assertStatus(422);
        $this->assertSame('10.0000', (string) Product::find($p['id'])->stock_qty);
    }

    public function test_unidade_decimal_guarda_a_fracao_sem_arredondar(): void
    {
        $p = $this->product(['stock_unit' => 'M', 'initial_stock' => 12.5, 'stock_min' => 2.25]);
        $this->assertSame('12.5000', (string) Product::find($p['id'])->stock_qty);

        $this->move($p['id'], 'saida', 0.125)->assertCreated()->assertJsonPath('quantity', '-0.1250');
        $this->move($p['id'], 'entrada', 2.375)->assertCreated();
        $this->assertSame('14.7500', (string) Product::find($p['id'])->stock_qty);

        // Mais casas do que o permitido é recusado, nunca arredondado.
        $this->move($p['id'], 'entrada', 0.0001)->assertStatus(422);
        $this->assertSame('14.7500', (string) Product::find($p['id'])->stock_qty);

        // Ajuste manual corrige o saldo e grava a diferença.
        $this->move($p['id'], 'ajuste', 13.2, 'Medição do rolo')->assertCreated()->assertJsonPath('quantity', '-1.5500');
        $this->move($p['id'], 'ajuste', 13.2, 'De novo')->assertStatus(422);

        // Histórico com unidade, justificativa e responsável.
        $hist = $this->getJson("/api/stock/movements?item_type=produto&item_id={$p['id']}")->assertOk()->json('data');
        $this->assertCount(4, $hist);
        $this->assertSame('M', $hist[0]['unit']);
        $this->assertSame('Medição do rolo', $hist[0]['notes']);
        $this->assertSame('Taylon', $hist[0]['responsible']);
        $this->assertSame('Estoque inicial do cadastro', $hist[3]['notes']);
    }

    public function test_justificativa_obrigatoria_para_retirar_ou_ajustar(): void
    {
        $p = $this->product(['initial_stock' => 5]);
        $this->move($p['id'], 'saida', 1, null)->assertStatus(422)->assertJsonValidationErrors('notes');
        $this->move($p['id'], 'perda', 1, '')->assertStatus(422);
        $this->move($p['id'], 'ajuste', 3, null)->assertStatus(422);
        $this->move($p['id'], 'entrada', 1, null)->assertCreated();
        $this->move($p['id'], 'perda', 1, 'Pedra caiu')->assertCreated();
    }

    public function test_unidade_validada_no_cadastro_e_na_troca(): void
    {
        $this->postJson('/api/products', ['name' => 'X', 'sku' => 'X1', 'type' => 'revenda', 'stock_unit' => 'TON', 'expense_ids' => []])
            ->assertStatus(422)->assertJsonValidationErrors('stock_unit');
        $this->postJson('/api/products', ['name' => 'X', 'sku' => 'X1', 'type' => 'revenda', 'stock_unit' => 'PCT', 'initial_stock' => 2.5, 'expense_ids' => []])
            ->assertStatus(422)->assertJsonValidationErrors('initial_stock');

        $p = $this->product(['stock_unit' => 'KG', 'initial_stock' => 2.5]);
        $payload = ['name' => $p['name'], 'sku' => $p['sku'], 'type' => 'revenda', 'purchase_cost' => 10, 'expense_ids' => []];
        // Saldo 2,5 kg não vira caixa inteira.
        $this->putJson("/api/products/{$p['id']}", $payload + ['stock_unit' => 'CX'])->assertStatus(422)->assertJsonValidationErrors('stock_unit');
        $this->putJson("/api/products/{$p['id']}", $payload + ['stock_unit' => 'G'])->assertOk()->assertJsonPath('stock_unit', 'G');
        // Sem mandar a unidade, ela continua a mesma.
        $this->putJson("/api/products/{$p['id']}", $payload)->assertOk()->assertJsonPath('stock_unit', 'G');
    }

    public function test_movimentacao_automatica_registra_o_processo_como_responsavel(): void
    {
        $p = Product::find($this->product(['initial_stock' => 3])['id']);
        StockMovement::actingAs('Loja virtual (Mercado Pago)', fn () => app(\App\Services\StockService::class)->move($p, 'saida', 1, null, 'Venda na loja'));
        $this->assertSame('Loja virtual (Mercado Pago)', StockMovement::latest('id')->first()->responsible);
        $this->assertNull(StockMovement::latest('id')->first()->created_by);
        $this->assertSame($this->owner->id, StockMovement::oldest('id')->first()->created_by);
    }
}
