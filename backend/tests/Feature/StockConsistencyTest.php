<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Material;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\AccountSetup;
use App\Support\Pricing;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** O saldo de cada item é sempre a soma das suas movimentações, em todos os fluxos que mexem no estoque. */
class StockConsistencyTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo', 'store_slug' => 'luxo']);
        Sanctum::actingAs($this->owner);
    }

    private function assertLedger(): void
    {
        foreach ([Material::class, Product::class] as $cls) {
            foreach ($cls::withoutGlobalScopes()->get() as $item) {
                $sum = StockMovement::withoutGlobalScopes()->where('item_type', $cls)->where('item_id', $item->id)->get()
                    ->reduce(fn ($a, $m) => $a->plus(Pricing::d($m->quantity)), Pricing::d(0));
                $this->assertTrue($sum->isEqualTo(Pricing::d($item->stock_qty)), "{$item->name}: saldo {$item->stock_qty}, movimentações {$sum}");
                $last = StockMovement::withoutGlobalScopes()->where('item_type', $cls)->where('item_id', $item->id)->latest('id')->first();
                if ($last) {
                    $this->assertTrue(Pricing::d($last->balance_after)->isEqualTo(Pricing::d($item->stock_qty)), "{$item->name}: saldo após da última movimentação");
                }
            }
        }
    }

    private function storeOrder(int $productId, int $qty): Order
    {
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();
        $n = $this->postJson('/api/store/orders', [
            'items' => [['id' => $productId, 'quantity' => $qty]], 'cep' => '30510-000', 'shipping_id' => 'opcao-1', 'payment_method' => 'pix',
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'street' => 'Rua A', 'number' => '1', 'district' => 'Centro', 'city' => 'BH', 'state' => 'MG',
        ], ['X-Loja' => 'luxo'])->assertCreated()->json('number');
        Sanctum::actingAs($this->owner);

        return Order::withoutGlobalScopes()->where('number', $n)->firstOrFail();
    }

    public function test_todos_os_fluxos_mantem_saldo_igual_ao_historico(): void
    {
        $m = $this->postJson('/api/materials', ['name' => 'Corrente', 'sku' => 'COR', 'calc_type' => 'metro', 'cost_per_meter' => 18, 'quantity_purchased' => 2, 'add_to_stock' => true])->assertCreated()->json();
        $p = $this->postJson('/api/products', [
            'name' => 'Colar', 'sku' => 'COL', 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 100, 'store_active' => true,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'expense_ids' => [], 'components' => [['material_id' => $m['id'], 'quantity' => 45]],
        ])->assertCreated()->json();
        $this->postJson('/api/productions', ['product_id' => $p['id'], 'quantity' => 4])->assertCreated();
        $this->assertLedger();
        $this->assertSame('4.0000', (string) Product::find($p['id'])->stock_qty);

        // Pedido online reserva 2; venda presencial leva 3 das 4 peças.
        $order = $this->storeOrder($p['id'], 2);
        $sale = $this->postJson('/api/sales', ['sold_at' => today()->toDateString(), 'items' => [['product_id' => $p['id'], 'quantity' => 3, 'unit_price' => 50]],
            'payment_method' => 'pix', 'payment_status' => 'recebido'])->assertCreated()->json();
        $this->assertLedger();

        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'pago'])->assertOk();
        $this->assertLedger();
        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'cancelado'])->assertOk();
        $this->assertLedger();
        $this->postJson("/api/sales/{$sale['id']}/cancel")->assertOk();
        $this->assertLedger();
        $this->assertSame('4.0000', (string) Product::find($p['id'])->stock_qty);

        // A tela de nova venda vê as peças reservadas por pedidos online.
        $this->storeOrder($p['id'], 1);
        $cat = collect($this->getJson('/api/sales/catalog')->assertOk()->json())->firstWhere('id', $p['id']);
        $this->assertSame(1, $cat['reserved']);
        $this->assertTrue($cat['producible']);

        $this->postJson('/api/stock/movements', ['item_type' => 'produto', 'item_id' => $p['id'], 'type' => 'perda', 'quantity' => 1, 'notes' => 'Quebrou'])->assertCreated();
        $this->postJson('/api/stock/movements', ['item_type' => 'produto', 'item_id' => $p['id'], 'type' => 'ajuste', 'quantity' => 10, 'notes' => 'Inventário'])->assertCreated();
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $m['id'], 'type' => 'saida', 'quantity' => 5, 'notes' => 'Uso'])->assertCreated();
        $this->assertLedger();
    }

    public function test_tela_de_estoque_mostra_reservas_e_busca_movimentacoes(): void
    {
        $m = $this->postJson('/api/materials', ['name' => 'Pérola', 'sku' => 'PER', 'calc_type' => 'unidade', 'unit_cost_input' => 1, 'quantity_purchased' => 20, 'add_to_stock' => true])->assertCreated()->json();
        $p = $this->postJson('/api/products', [
            'name' => 'Colar Pérola', 'sku' => 'COL-PER', 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 100, 'store_active' => true,
            'expense_ids' => [], 'components' => [['material_id' => $m['id'], 'quantity' => 2]],
        ])->assertCreated()->json();
        $this->postJson('/api/productions', ['product_id' => $p['id'], 'quantity' => 3])->assertCreated();
        $this->storeOrder($p['id'], 2);

        $row = collect($this->getJson('/api/stock')->assertOk()->json('products'))->firstWhere('id', $p['id']);
        $this->assertSame(2, $row['reserved']);
        $this->assertSame(1, $row['available']);

        // Busca no histórico por nome (sem diferenciar maiúsculas) ou código.
        $this->assertGreaterThan(0, $this->getJson('/api/stock/movements?search=colar')->assertOk()->json('total'));
        $this->assertSame(0, collect($this->getJson('/api/stock/movements?search=col-per')->json('data'))
            ->reject(fn ($mv) => $mv['item']['id'] === $p['id'] && str_ends_with($mv['item_type'], 'Product'))->count());
        $this->assertSame(0, $this->getJson('/api/stock/movements?search=inexistente')->json('total'));
    }

    public function test_peca_montada_sem_estoque_e_produzida_na_venda(): void
    {
        $m = $this->postJson('/api/materials', ['name' => 'Pingente', 'sku' => 'PIN', 'calc_type' => 'unidade', 'unit_cost_input' => 2, 'quantity_purchased' => 5, 'add_to_stock' => true])->assertCreated()->json();
        $p = $this->postJson('/api/products', [
            'name' => 'Brinco', 'sku' => 'BRI', 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 100,
            'expense_ids' => [], 'components' => [['material_id' => $m['id'], 'quantity' => 2]],
        ])->assertCreated()->json();
        $this->postJson('/api/productions', ['product_id' => $p['id'], 'quantity' => 1])->assertCreated(); // 1 pronto, sobram 3 pingentes

        $sale = $this->postJson('/api/sales', ['sold_at' => today()->toDateString(), 'items' => [['product_id' => $p['id'], 'quantity' => 2, 'unit_price' => 30]],
            'payment_method' => 'pix', 'payment_status' => 'recebido'])->assertCreated()->json();
        $this->assertSame(1, $sale['items'][0]['produced_qty']);
        $this->assertSame(2, $sale['items'][0]['stock_deducted_qty']);
        $this->assertSame('0.0000', (string) Product::find($p['id'])->stock_qty);
        $this->assertSame('1.0000', (string) Material::find($m['id'])->stock_qty);
        $this->assertLedger();

        // Materiais insuficientes: não produz e vende só o que havia.
        $sale2 = $this->postJson('/api/sales', ['sold_at' => today()->toDateString(), 'items' => [['product_id' => $p['id'], 'quantity' => 1, 'unit_price' => 30]],
            'payment_method' => 'pix', 'payment_status' => 'recebido'])->assertCreated()->json();
        $this->assertSame(0, $sale2['items'][0]['produced_qty']);
        $this->assertSame(0, $sale2['items'][0]['stock_deducted_qty']);
        $this->assertSame('1.0000', (string) Material::find($m['id'])->stock_qty);

        // Cancelar devolve as peças prontas ao estoque.
        $this->postJson("/api/sales/{$sale['id']}/cancel")->assertOk();
        $this->assertSame('2.0000', (string) Product::find($p['id'])->stock_qty);
        $this->assertLedger();
    }
}
