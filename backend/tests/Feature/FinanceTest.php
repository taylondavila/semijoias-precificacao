<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 11, 15)->setTime(10, 0));
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Sanctum::actingAs($this->owner);
    }

    private function cat(string $kind, string $name): int
    {
        return FinanceCategory::withoutGlobalScopes()->where(['user_id' => $this->owner->id, 'kind' => $kind, 'name' => $name])->value('id');
    }

    public function test_conta_nova_tem_categorias_padrao_e_isoladas(): void
    {
        $cats = $this->getJson('/api/finance/categories')->assertOk()->json();
        $this->assertCount(count(FinanceCategory::DEFAULTS), $cats);

        $this->postJson('/api/finance/categories', ['name' => 'Feiras', 'kind' => 'despesa'])->assertCreated();
        $this->postJson('/api/finance/categories', ['name' => 'Feiras', 'kind' => 'despesa'])->assertStatus(422);

        $other = User::factory()->create();
        Sanctum::actingAs($other);
        $this->assertCount(0, $this->getJson('/api/finance/categories')->json());
        $this->postJson('/api/finance/entries', ['kind' => 'despesa', 'description' => 'X', 'amount' => 10, 'due_date' => '2026-11-15', 'category_id' => $this->cat('despesa', 'Feiras')])
            ->assertStatus(422)->assertJsonValidationErrors('category_id');
    }

    public function test_lancamentos_pagar_e_resumo_do_mes(): void
    {
        $aluguel = $this->postJson('/api/finance/entries', ['kind' => 'despesa', 'description' => 'Aluguel', 'amount' => 800, 'due_date' => '2026-11-10', 'category_id' => $this->cat('despesa', 'Aluguel e contas')])
            ->assertCreated()->assertJsonPath('status', 'atrasado')->json();
        $this->postJson('/api/finance/entries', ['kind' => 'receita', 'description' => 'Venda feira', 'amount' => 1500.5, 'due_date' => '2026-11-12', 'paid_at' => '2026-11-12', 'payment_method' => 'pix'])
            ->assertCreated()->assertJsonPath('status', 'pago');
        $this->postJson('/api/finance/entries', ['kind' => 'receita', 'description' => 'Consignado', 'amount' => 300, 'due_date' => '2026-11-28'])
            ->assertCreated()->assertJsonPath('status', 'aberto');
        $this->postJson('/api/finance/entries', ['kind' => 'despesa', 'description' => 'Categoria errada', 'amount' => 1, 'due_date' => '2026-11-28', 'category_id' => $this->cat('receita', 'Outras receitas')])
            ->assertStatus(422);

        $s = $this->getJson('/api/finance/summary?from=2026-11-01&to=2026-11-30')->assertOk()->json();
        $this->assertSame('1500.50', $s['cards']['received']);
        $this->assertSame('0.00', $s['cards']['paid']);
        $this->assertSame('300.00', $s['cards']['to_receive']);
        $this->assertSame('800.00', $s['cards']['to_pay']);
        $this->assertSame('800.00', $s['cards']['overdue_pay']);
        $this->assertSame('1000.50', $s['cards']['forecast']);

        $this->postJson("/api/finance/entries/{$aluguel['id']}/pay", ['paid_at' => '2026-11-15'])->assertOk()->assertJsonPath('status', 'pago');
        $s = $this->getJson('/api/finance/summary?from=2026-11-01&to=2026-11-30')->json();
        $this->assertSame('800.00', $s['cards']['paid']);
        $this->assertSame('700.50', $s['cards']['result']);
        $this->assertSame('46.68', $s['cards']['margin']);
        $this->assertSame('700.50', $s['cards']['cash_balance']);
        $this->assertSame('Aluguel e contas', $s['expenses_by_category'][0]['name']);
        $this->assertSame('1500.50', collect($s['months'])->firstWhere('month', '2026-11')['receitas']);

        $list = $this->getJson('/api/finance/entries?from=2026-11-01&to=2026-11-30&kind=receita')->assertOk()->json();
        $this->assertSame(2, $list['total']);
        $this->assertSame('1800.50', $list['totals']['receitas']);
        $this->assertSame('1500.50', $list['totals']['recebido']);

        $this->postJson("/api/finance/entries/{$aluguel['id']}/unpay")->assertOk()->assertJsonPath('status', 'atrasado');
        $this->assertSame(1, $this->getJson('/api/finance/entries?status=atrasado')->json('total'));
    }

    public function test_parcelas_dividem_valor_e_mensal_repete(): void
    {
        $this->postJson('/api/finance/entries', ['kind' => 'despesa', 'description' => 'Máquina', 'amount' => 100, 'due_date' => '2026-01-31', 'repeat' => 3, 'repeat_mode' => 'parcelas'])->assertCreated();
        $parts = FinanceEntry::where('description', 'like', 'Máquina%')->orderBy('installment')->get();
        $this->assertSame(['33.34', '33.33', '33.33'], $parts->pluck('amount')->all());
        $this->assertSame(['2026-01-31', '2026-02-28', '2026-03-31'], $parts->map(fn ($e) => $e->due_date->toDateString())->all());
        $this->assertSame('Máquina (2/3)', $parts[1]->description);

        $this->postJson('/api/finance/entries', ['kind' => 'despesa', 'description' => 'Internet', 'amount' => 99.9, 'due_date' => '2026-11-05', 'repeat' => 12])->assertCreated();
        $this->assertSame(12, FinanceEntry::where('description', 'Internet')->where('amount', 99.9)->count());

        // Apagar "esta e as próximas" mantém as anteriores.
        $third = FinanceEntry::where('description', 'Internet')->where('installment', 3)->first();
        $this->deleteJson("/api/finance/entries/{$third->id}?series=1")->assertNoContent();
        $this->assertSame(2, FinanceEntry::where('description', 'Internet')->count());
    }

    public function test_pedido_pago_vira_receita_e_cancelado_sai(): void
    {
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo', 'store_slug' => 'luxo']);
        $r = $this->postJson('/api/products', [
            'name' => 'Colar', 'sku' => 'COL-1', 'type' => 'revenda', 'purchase_cost' => 20, 'pricing_method' => 'markup', 'profit_rate' => 100,
            'manual_price' => 69.90, 'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [],
        ])->assertCreated();
        Product::withoutGlobalScopes()->whereKey($r->json('id'))->update(['stock_qty' => 5]);
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();

        $number = $this->postJson('/api/store/orders', [
            'items' => [['id' => $r->json('id'), 'quantity' => 1]],
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'cep' => '30510-000', 'street' => 'Rua A', 'number' => '1', 'district' => 'Centro', 'city' => 'BH', 'state' => 'MG',
            'shipping_id' => 'opcao-1', 'payment_method' => 'pix',
        ], ['X-Loja' => 'luxo'])->assertCreated()->json('number');
        $order = Order::withoutGlobalScopes()->where('number', $number)->firstOrFail();
        $this->assertSame(0, FinanceEntry::withoutGlobalScopes()->count());

        Sanctum::actingAs($this->owner);
        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'pago'])->assertOk();
        $entry = FinanceEntry::where('order_id', $order->id)->firstOrFail();
        $this->assertSame((string) $order->fresh()->total, (string) $entry->amount);
        $this->assertSame('receita', $entry->kind);
        $this->assertSame('pago', $entry->status);
        $this->assertSame('Vendas da loja', $entry->category->name);

        // Mudar de pago para enviado não duplica; não dá para editar à mão.
        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'enviado'])->assertOk();
        $this->assertSame(1, FinanceEntry::count());
        $this->putJson("/api/finance/entries/{$entry->id}", ['description' => 'x', 'amount' => 1, 'due_date' => '2026-11-15'])->assertStatus(422);
        $this->assertSame('1', (string) $this->getJson('/api/finance/summary')->json('cards.store_orders'));

        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'cancelado'])->assertOk();
        $this->assertSame(0, FinanceEntry::count());
    }

    public function test_compra_de_material_pode_virar_despesa(): void
    {
        $m = $this->postJson('/api/materials', ['name' => 'Pingente', 'sku' => 'PIN-01', 'calc_type' => 'unidade', 'unit_cost_input' => 2.5])->assertCreated()->json();
        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $m['id'], 'type' => 'entrada', 'quantity' => 10, 'unit_cost' => 2.75, 'add_expense' => true])->assertCreated();
        $e = FinanceEntry::firstOrFail();
        $this->assertSame('27.50', (string) $e->amount);
        $this->assertSame('despesa', $e->kind);
        $this->assertSame('Compra de materiais', $e->category->name);
        $this->assertSame('pago', $e->status);

        $this->postJson('/api/stock/movements', ['item_type' => 'material', 'item_id' => $m['id'], 'type' => 'entrada', 'quantity' => 5, 'unit_cost' => 2])->assertCreated();
        $this->assertSame(1, FinanceEntry::count());
    }
}
