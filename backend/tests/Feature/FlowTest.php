<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FlowTest extends TestCase
{
    use RefreshDatabase;

    private function login(): User
    {
        $u = User::factory()->create();
        Sanctum::actingAs($u);
        app(AccountSetup::class)->run($u);

        return $u;
    }

    /** Cria os materiais do exemplo da especificação e o colar montado. */
    private function colar(): array
    {
        $corrente = $this->postJson('/api/materials', ['name' => 'Corrente veneziana', 'sku' => 'COR-01', 'calc_type' => 'metro', 'cost_per_meter' => 18, 'quantity_purchased' => 10, 'add_to_stock' => true])->assertCreated()->json();
        $pingente = $this->postJson('/api/materials', ['name' => 'Pingente coração', 'sku' => 'PIN-01', 'calc_type' => 'unidade', 'unit_cost_input' => 2.5, 'quantity_purchased' => 20, 'add_to_stock' => true])->assertCreated()->json();
        $fecho = $this->postJson('/api/materials', ['name' => 'Fecho lagosta', 'sku' => 'FEC-01', 'calc_type' => 'pacote', 'pack_quantity' => 5, 'pack_cost' => 9, 'quantity_purchased' => 2, 'add_to_stock' => true])->assertCreated()->json();
        $emb = $this->postJson('/api/materials', ['name' => 'Saquinho', 'sku' => 'EMB-01', 'calc_type' => 'unidade', 'purchase_cost' => 15, 'quantity_purchased' => 10, 'add_to_stock' => true])->assertCreated()->json();

        $p = $this->postJson('/api/products', [
            'name' => 'Colar Dourado com Pingente', 'sku' => 'COL-01', 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 100,
            'components' => [
                ['material_id' => $corrente['id'], 'quantity' => 45],
                ['material_id' => $pingente['id'], 'quantity' => 1],
                ['material_id' => $fecho['id'], 'quantity' => 1],
                ['material_id' => $emb['id'], 'quantity' => 1],
            ],
        ])->assertCreated()->json();

        return compact('corrente', 'pingente', 'fecho', 'emb', 'p');
    }

    public function test_cadastro_cria_padroes_e_token(): void
    {
        $r = $this->postJson('/api/register', ['name' => 'Loja', 'email' => 'a@b.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123'])->assertCreated();
        $this->assertNotEmpty($r->json('token'));
        $this->withToken($r->json('token'))->getJson('/api/categories')->assertOk()->assertJsonCount(10);
        $this->withToken($r->json('token'))->getJson('/api/units')->assertOk()->assertJsonCount(6);
    }

    public function test_materiais_calculam_custo_unitario(): void
    {
        $this->login();
        $x = $this->colar();
        $this->assertSame('0.18000000', $x['corrente']['unit_cost']);
        $this->assertSame('1000.0000', $x['corrente']['stock_qty']); // 10 m = 1000 cm
        $this->assertSame('1.80000000', $x['fecho']['unit_cost']);
        $this->assertSame('10.0000', $x['fecho']['stock_qty']); // 2 pacotes × 5
        $this->assertSame('1.50000000', $x['emb']['unit_cost']);
        $this->postJson('/api/materials', ['name' => 'X', 'sku' => 'X', 'calc_type' => 'pacote', 'pack_quantity' => 0, 'pack_cost' => 9])->assertStatus(422);
        // campos opcionais vazios (como o app envia) não podem quebrar
        $this->postJson('/api/materials', ['name' => 'Y', 'sku' => 'Y', 'calc_type' => 'metro', 'cost_per_meter' => 18, 'quantity_purchased' => '', 'stock_min' => '', 'purchase_cost' => '', 'add_to_stock' => true])->assertCreated();
        $this->postJson('/api/products', ['name' => 'Z', 'sku' => 'Z', 'type' => 'revenda', 'purchase_cost' => 10, 'additional_cost' => '', 'stock_min' => '', 'manual_price' => ''])->assertCreated()->assertJsonPath('sale_price', '20.00');
    }

    public function test_montagem_e_preco(): void
    {
        $this->login();
        $p = $this->colar()['p'];
        $this->assertSame('13.90000000', $p['unit_cost']);
        $this->assertSame('27.80', $p['sale_price']);
        $this->assertSame('8.1000', $p['components'][0]['cost']);
    }

    public function test_alterar_material_recalcula_produto_e_grava_historico(): void
    {
        $this->login();
        $x = $this->colar();
        $c = $x['corrente'];
        $this->putJson("/api/materials/{$c['id']}", ['name' => $c['name'], 'sku' => $c['sku'], 'calc_type' => 'metro', 'cost_per_meter' => 20, 'quantity_purchased' => 10])
            ->assertOk()->assertJsonPath('products_recalculated', 1);
        $p = $this->getJson("/api/products/{$x['p']['id']}")->json();
        $this->assertSame('14.80000000', $p['unit_cost']); // 9,00 + 2,50 + 1,80 + 1,50
        $this->assertSame('29.60', $p['sale_price']);
        $h = $this->getJson("/api/products/{$x['p']['id']}/history")->json();
        $this->assertSame('29.60', $h[0]['new_price']);
        $this->assertSame('27.80', $h[0]['old_price']);
    }

    public function test_despesas_percentuais_e_margem_invalida(): void
    {
        $this->login();
        $x = $this->colar();
        $cartao = $this->postJson('/api/expenses', ['name' => 'Cartão', 'type' => 'taxa_cartao', 'mode' => 'percentual_venda', 'value' => 5])->assertCreated()->json();
        $mkt = $this->postJson('/api/expenses', ['name' => 'Marketplace', 'type' => 'taxa_marketplace', 'mode' => 'percentual_venda', 'value' => 15])->assertCreated()->json();
        $p = $x['p'];
        $base = ['name' => $p['name'], 'sku' => $p['sku'], 'type' => 'montado', 'expense_ids' => [$cartao['id'], $mkt['id']]];
        $r = $this->putJson("/api/products/{$p['id']}", $base + ['pricing_method' => 'margem', 'profit_rate' => 30])->assertOk()->json();
        $this->assertSame('27.80', $r['sale_price']); // 13,90 / (1 − 0,30 − 0,20)
        $this->assertSame('30.0000', $r['real_margin']);

        $this->putJson("/api/products/{$p['id']}", $base + ['pricing_method' => 'margem', 'profit_rate' => 80])
            ->assertStatus(422)->assertJsonPath('message', 'Margem + despesas sobre a venda devem ser menores que 100%.');
    }

    public function test_calculadora(): void
    {
        $this->login();
        $this->postJson('/api/pricing/calculate', ['cost' => 20, 'method' => 'markup', 'rate' => 100, 'quantity' => 10])
            ->assertOk()->assertJsonPath('unit_price', '40.00')->assertJsonPath('total_profit', '200.0000');
        $this->postJson('/api/pricing/calculate', ['cost' => 20, 'method' => 'margem', 'rate' => 100])->assertStatus(422);
    }

    public function test_producao_baixa_materiais(): void
    {
        $this->login();
        $x = $this->colar();
        $this->postJson('/api/productions', ['product_id' => $x['p']['id'], 'quantity' => 4])->assertCreated();
        $this->assertSame('820.0000', $this->getJson("/api/materials/{$x['corrente']['id']}")->json('stock_qty'));
        $this->assertSame('6.0000', $this->getJson("/api/materials/{$x['fecho']['id']}")->json('stock_qty'));
        $this->assertSame('4.0000', $this->getJson("/api/products/{$x['p']['id']}")->json('stock_qty'));
        // Só há 6 fechos: produzir 7 deve falhar
        $this->postJson('/api/productions', ['product_id' => $x['p']['id'], 'quantity' => 7])->assertStatus(422);
        $this->assertSame('6.0000', $this->getJson("/api/materials/{$x['fecho']['id']}")->json('stock_qty'));
    }

    public function test_movimentacoes_e_custo_medio(): void
    {
        $this->login();
        $x = $this->colar();
        $id = $x['pingente']['id'];
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $id, 'type' => 'entrada', 'quantity' => 20, 'unit_cost' => 3.5])->assertCreated();
        $m = $this->getJson("/api/materials/{$id}")->json();
        $this->assertSame('40.0000', $m['stock_qty']);
        $this->assertSame('3.00000000', $m['average_cost']);
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $id, 'type' => 'perda', 'quantity' => 2, 'notes' => 'Quebrou'])->assertCreated();
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $id, 'type' => 'saida', 'quantity' => 999, 'notes' => 'Uso'])->assertStatus(422);
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $id, 'type' => 'ajuste', 'quantity' => 30, 'notes' => 'Inventário'])->assertCreated()->assertJsonPath('quantity', '-8.0000');
        $this->assertSame(4, $this->getJson('/api/stock/movements?item_type=material&item_id='.$id)->json('total'));
    }

    public function test_tabela_de_precos_exportacao_e_massa(): void
    {
        $this->login();
        $x = $this->colar();
        $this->getJson('/api/price-table?sort=price&dir=desc&search=colar')->assertOk()->assertJsonCount(1);
        $csv = $this->get('/api/price-table/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('"Colar Dourado com Pingente";COL-01;;13,90;27,80;13,90', $csv);
        $this->postJson('/api/price-table/bulk-update', ['method' => 'margem', 'rate' => 50])->assertOk()->assertJsonPath('updated', 1);
        $this->assertSame('27.80', $this->getJson("/api/products/{$x['p']['id']}")->json('sale_price'));
        $this->postJson('/api/price-table/bulk-update', ['method' => 'margem', 'rate' => 100])->assertStatus(422);
    }

    public function test_dashboard_e_relatorios(): void
    {
        $this->login();
        $x = $this->colar();
        $this->postJson('/api/productions', ['product_id' => $x['p']['id'], 'quantity' => 2])->assertCreated();
        $d = $this->getJson('/api/dashboard')->assertOk()->json();
        $this->assertSame(1, $d['cards']['products']);
        $this->assertSame(4, $d['cards']['materials']);
        $this->assertSame('55.60', $d['cards']['stock_sale_value']);
        $this->assertSame('27.80', $d['cards']['potential_profit']);
        foreach (['custo', 'preco', 'lucro', 'materiais', 'estoque', 'rentaveis', 'margem_baixa', 'historico'] as $t) {
            $this->getJson("/api/reports/{$t}")->assertOk();
        }
        $this->assertSame('16.20', collect($this->getJson('/api/reports/materiais')->json('rows'))->firstWhere('sku', 'COR-01')['cost']);
    }

    public function test_isolamento_entre_usuarios(): void
    {
        $this->login();
        $x = $this->colar();
        $this->login();
        $this->getJson("/api/products/{$x['p']['id']}")->assertNotFound();
        $this->getJson('/api/materials')->assertOk()->assertJsonCount(0);
        $this->postJson('/api/products', ['name' => 'Y', 'sku' => 'COL-01', 'type' => 'montado', 'components' => [['material_id' => $x['corrente']['id'], 'quantity' => 1]]])->assertStatus(422);
    }
}
