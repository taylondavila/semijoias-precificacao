<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreCheckoutTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo Semi Joias', 'store_slug' => 'luxo-semi-joias']);
    }

    private function product(array $attrs = []): Product
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', array_merge([
            'name' => 'Peça '.uniqid(), 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 69.90,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [],
        ], $attrs))->assertCreated();
        $p = Product::withoutGlobalScopes()->findOrFail($r->json('id'));
        $p->forceFill(['stock_qty' => $attrs['stock'] ?? 5])->saveQuietly();
        $this->guest();

        return $p;
    }

    private function guest(): static
    {
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();

        return $this;
    }

    private function coupon(array $attrs = []): Coupon
    {
        return Coupon::create(array_merge(['user_id' => $this->owner->id, 'code' => '15OFF', 'type' => 'percentual', 'value' => 15], $attrs));
    }

    private function customer(array $extra = []): array
    {
        return array_merge([
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'cep' => '30510-000', 'street' => 'Rua dos Aimorés', 'number' => '123', 'complement' => 'Apto 101',
            'district' => 'Funcionários', 'city' => 'Belo Horizonte', 'state' => 'MG', 'shipping_id' => 'opcao-1', 'payment_method' => 'cartao',
        ], $extra);
    }

    public function test_cotacao_do_mock_com_cupom_frete_e_pix(): void
    {
        $a = $this->product(['manual_price' => 69.90, 'promo_price' => 55.90]);
        $b = $this->product(['manual_price' => 49.90, 'promo_price' => 42.40]);
        $this->coupon();

        $q = $this->postJson('/api/store/cart', [
            'items' => [['id' => $a->id, 'quantity' => 1], ['id' => $b->id, 'quantity' => 1]],
            'coupon' => '15off', 'cep' => '30510000', 'shipping_id' => 'opcao-1',
        ])->assertOk()->json();

        $this->assertSame('98.30', $q['subtotal']);
        $this->assertSame('14.75', $q['discount']);
        $this->assertSame('12.90', $q['shipping']['selected']['price']);
        $this->assertSame('96.45', $q['total']);
        $this->assertSame('100.70', $q['shipping']['remaining_for_free']);
        $this->assertStringNotContainsString('cost', json_encode($q));

        // Pix: 5% sobre os produtos já com cupom (83,55) = 4,18.
        $pix = $this->postJson('/api/store/cart', [
            'items' => [['id' => $a->id, 'quantity' => 1], ['id' => $b->id, 'quantity' => 1]],
            'coupon' => '15OFF', 'cep' => '30510000', 'shipping_id' => 'opcao-1', 'payment_method' => 'pix', 'gift_wrap' => true,
        ])->json();
        $this->assertSame('4.18', $pix['payment']['discount']);
        $this->assertSame('98.17', $pix['total']); // 83,55 + 5,90 + 12,90 - 4,18
    }

    public function test_preco_e_estoque_vem_do_servidor(): void
    {
        $p = $this->product(['stock' => 2]);
        $q = $this->postJson('/api/store/cart', ['items' => [['id' => $p->id, 'quantity' => 5], ['id' => 999999, 'quantity' => 1]]])->json();
        $this->assertSame(2, $q['items'][0]['quantity']);
        $this->assertSame('69.90', $q['items'][0]['unit_price']);
        $this->assertCount(2, $q['issues']);
    }

    public function test_cupom_invalido_expirado_e_minimo(): void
    {
        $p = $this->product();
        $this->coupon(['code' => 'VELHO', 'ends_at' => now()->subDay()]);
        $this->coupon(['code' => 'MIN300', 'min_subtotal' => 300]);
        $items = [['id' => $p->id, 'quantity' => 1]];
        $this->assertFalse($this->postJson('/api/store/cart', ['items' => $items, 'coupon' => 'NAOEXISTE'])->json('coupon.valid'));
        $this->assertSame('Este cupom expirou.', $this->postJson('/api/store/cart', ['items' => $items, 'coupon' => 'VELHO'])->json('coupon.message'));
        $this->assertStringContainsString('300,00', $this->postJson('/api/store/cart', ['items' => $items, 'coupon' => 'MIN300'])->json('coupon.message'));
    }

    public function test_pedido_reserva_estoque_e_nao_vende_alem(): void
    {
        $p = $this->product(['stock' => 1]);
        $this->coupon(['max_uses' => 5]);
        $r = $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]], 'coupon' => '15OFF']))->assertCreated();
        $number = $r->json('number');
        $this->assertMatchesRegularExpression('/^PED-\d{5}$/', $number);
        $this->assertSame('aguardando_pagamento', $r->json('order.status'));
        $this->assertSame(1, Coupon::withoutGlobalScopes()->value('used_count'));

        // Reservado: some do estoque disponível para a próxima cliente.
        $this->assertFalse($this->getJson("/api/store/products/{$p->slug}")->json('available'));
        $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]]]))->assertStatus(409);

        // A confirmação exige o token.
        $this->getJson("/api/store/orders/{$number}?token=errado")->assertNotFound();
        $show = $this->getJson("/api/store/orders/{$number}?token=".$r->json('token'))->assertOk()->json();
        $this->assertSame('***.***.***-25', $show['customer']['cpf']);
        $this->assertArrayNotHasKey('ip', $show);

        // Expirado: a reserva cai.
        Order::withoutGlobalScopes()->where('number', $number)->update(['expires_at' => now()->subMinute()]);
        $this->assertTrue($this->getJson("/api/store/products/{$p->slug}")->json('available'));
    }

    public function test_validacoes_do_checkout(): void
    {
        $p = $this->product();
        $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]], 'cpf' => '123.456.789-00', 'name' => 'Maria']))
            ->assertStatus(422)->assertJsonValidationErrors(['cpf', 'name']);
        $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]], 'expected_total' => '1.00']))
            ->assertStatus(409)->assertJsonPath('quote.total', '82.80');
    }

    public function test_painel_pagamento_baixa_estoque_e_cancelamento_devolve(): void
    {
        $p = $this->product(['stock' => 3]);
        $number = $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 2]]]))->assertCreated()->json('number');
        $order = Order::withoutGlobalScopes()->where('number', $number)->first();

        $other = User::factory()->create();
        Sanctum::actingAs($other);
        $this->getJson("/api/orders/{$order->id}")->assertNotFound();

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/orders')->assertOk()->assertJsonPath('data.0.number', $number);
        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'pago'])->assertOk()->assertJsonPath('status', 'pago');
        $p->refresh();
        $this->assertSame('1.0000', (string) $p->stock_qty);
        $this->assertSame(2, $p->sold_count);

        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'enviado', 'tracking_code' => 'BR123'])->assertOk();
        $this->assertSame('1.0000', (string) $p->fresh()->stock_qty); // não baixa duas vezes

        $this->putJson("/api/orders/{$order->id}/status", ['status' => 'cancelado'])->assertOk();
        $this->assertSame('3.0000', (string) $p->fresh()->stock_qty);
        $this->assertSame(0, $p->fresh()->sold_count);
    }

    public function test_acompanhar_pedido_por_numero_e_email(): void
    {
        $p = $this->product();
        $number = $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]]]))->json('number');
        $this->postJson('/api/store/orders/lookup', ['number' => $number, 'email' => 'outra@example.com'])->assertNotFound();
        $this->postJson('/api/store/orders/lookup', ['number' => '#'.strtolower($number), 'email' => 'MARIA@example.com'])
            ->assertOk()->assertJsonPath('status_label', 'Aguardando pagamento');
    }

    public function test_cupons_no_painel(): void
    {
        Sanctum::actingAs($this->owner);
        $this->postJson('/api/coupons', ['code' => 'bemvinda10', 'type' => 'percentual', 'value' => 10, 'active' => true])
            ->assertCreated()->assertJsonPath('code', 'BEMVINDA10');
        $this->postJson('/api/coupons', ['code' => 'BEMVINDA10', 'type' => 'fixo', 'value' => 5])->assertStatus(422);
        $this->postJson('/api/coupons', ['code' => 'X', 'type' => 'percentual', 'value' => 150])->assertStatus(422);
    }

    public function test_navegar_na_loja_nao_consome_o_limite_de_pedidos(): void
    {
        $p = $this->product();
        for ($i = 0; $i < 15; $i++) {
            $this->postJson('/api/store/cart', ['items' => [['id' => $p->id, 'quantity' => 1]]])->assertOk();
        }
        $this->postJson('/api/store/orders', $this->customer(['items' => [['id' => $p->id, 'quantity' => 1]]]))->assertCreated();
    }
}
