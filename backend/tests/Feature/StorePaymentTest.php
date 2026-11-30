<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StorePaymentTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.mercadopago.access_token' => 'TEST-token',
            'services.mercadopago.webhook_secret' => 'segredo',
            'services.mercadopago.public_url' => 'https://loja.test',
        ]);
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo Semi Joias', 'store_slug' => 'luxo-semi-joias']);
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', [
            'name' => 'Colar Teste', 'sku' => 'COL-T', 'type' => 'revenda', 'purchase_cost' => 20, 'pricing_method' => 'markup',
            'profit_rate' => 100, 'manual_price' => 100, 'category_id' => Category::where('name', 'Colares')->value('id'),
            'store_active' => true, 'expense_ids' => [],
        ])->assertCreated();
        $this->product = Product::withoutGlobalScopes()->findOrFail($r->json('id'));
        $this->product->forceFill(['stock_qty' => 3])->saveQuietly();
        Auth::forgetGuards();
    }

    private function order(string $method): array
    {
        return $this->postJson('/api/store/orders', [
            'items' => [['id' => $this->product->id, 'quantity' => 1]], 'cep' => '30510-000', 'shipping_id' => 'opcao-1', 'payment_method' => $method,
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'street' => 'Rua A', 'number' => '1', 'district' => 'Centro', 'city' => 'Belo Horizonte', 'state' => 'MG',
        ])->assertCreated()->json();
    }

    private function signed(string $id): array
    {
        $ts = '1700000000';
        $v1 = hash_hmac('sha256', "id:{$id};request-id:req-1;ts:{$ts};", 'segredo');

        return ['x-signature' => "ts={$ts},v1={$v1}", 'x-request-id' => 'req-1'];
    }

    public function test_pix_gera_qr_code_e_webhook_aprova_e_baixa_estoque(): void
    {
        Http::fake([
            '*/v1/payments' => Http::response(['id' => 555, 'status' => 'pending', 'point_of_interaction' => ['transaction_data' => ['qr_code' => '000201PIX', 'qr_code_base64' => 'iVBOR']]], 201),
        ]);
        $r = $this->order('pix');
        $n = $r['number'];
        $this->assertSame('000201PIX', $r['order']['payment']['pix_qr_code']);
        $this->assertSame('107.90', $r['order']['total']); // 100 + 12,90 - 5% Pix (5,00)
        Http::assertSent(fn ($req) => $req->url() === 'https://api.mercadopago.com/v1/payments'
            && $req['payment_method_id'] === 'pix' && $req['transaction_amount'] === 107.9
            && $req['notification_url'] === 'https://loja.test/api/store/webhooks/mercadopago'
            && $req->hasHeader('X-Idempotency-Key', "{$n}-pix-1"));
        Http::fake(['*/v1/payments/555' => Http::response(['id' => 555, 'status' => 'approved', 'status_detail' => 'accredited', 'external_reference' => $n, 'transaction_amount' => 107.9])]);

        // Assinatura errada é recusada.
        $this->postJson('/api/store/webhooks/mercadopago', ['type' => 'payment', 'data' => ['id' => '555']], ['x-signature' => 'ts=1,v1=errado', 'x-request-id' => 'req-1'])
            ->assertStatus(401);

        $this->postJson('/api/store/webhooks/mercadopago?data.id=555&type=payment', ['type' => 'payment', 'data' => ['id' => '555']], $this->signed('555'))->assertOk();
        $o = Order::withoutGlobalScopes()->where('number', $n)->first();
        $this->assertSame('pago', $o->status);
        $this->assertSame('approved', $o->payment_status);
        $this->assertSame('2.0000', (string) $this->product->fresh()->stock_qty);
    }

    public function test_valor_diferente_nao_marca_como_pago(): void
    {
        Http::fake(['*/v1/payments' => Http::response(['id' => 777, 'status' => 'pending'], 201)]);
        $n = $this->order('pix')['number'];
        Http::fake(['*/v1/payments/777' => Http::response(['id' => 777, 'status' => 'approved', 'external_reference' => $n, 'transaction_amount' => 1.0])]);
        $this->postJson('/api/store/webhooks/mercadopago', ['type' => 'payment', 'data' => ['id' => '777']], $this->signed('777'))->assertOk();
        $o = Order::withoutGlobalScopes()->first();
        $this->assertSame('aguardando_pagamento', $o->status);
        $this->assertStringContainsString('diferente do total', $o->admin_notes);
        $this->assertSame('3.0000', (string) $this->product->fresh()->stock_qty);
    }

    public function test_boleto_e_cartao(): void
    {
        Http::fake([
            '*/v1/payments' => Http::response(['id' => 888, 'status' => 'pending', 'transaction_details' => ['external_resource_url' => 'https://mp/boleto', 'digitable_line' => '2379...']], 201),
            '*/checkout/preferences' => Http::response(['id' => 'pref-1', 'init_point' => 'https://mp/checkout'], 201),
        ]);
        $b = $this->order('boleto');
        $this->assertSame('https://mp/boleto', $b['order']['payment']['boleto_url']);
        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/v1/payments') && $req['payment_method_id'] === 'bolbradesco' && $req['payer']['address']['zip_code'] === '30510000');

        $c = $this->order('cartao');
        $this->assertSame('https://mp/checkout', $c['order']['payment']['checkout_url']);
        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/checkout/preferences')
            && $req['external_reference'] === $c['number'] && str_contains($req['back_urls']['success'], "/pedido/{$c['number']}?token="));
        $this->assertStringNotContainsString('cpf', json_encode($c['order']['payment']));
    }

    public function test_falha_no_mercado_pago_nao_perde_pedido_e_permite_tentar_de_novo(): void
    {
        Http::fake(['*/v1/payments' => Http::sequence()->push(['message' => 'erro'], 500)->push(['message' => 'erro'], 500)->push(['message' => 'erro'], 500)
            ->push(['id' => 9, 'status' => 'pending', 'point_of_interaction' => ['transaction_data' => ['qr_code' => 'ok']]], 201)]);
        $r = $this->order('pix');
        $this->assertNotEmpty($r['order']['payment']['error']);
        $again = $this->postJson("/api/store/orders/{$r['number']}/pay", ['token' => $r['token']])->assertOk()->json();
        $this->assertSame('ok', $again['payment']['pix_qr_code']);
        $this->postJson("/api/store/orders/{$r['number']}/pay", ['token' => 'x'])->assertNotFound();
    }

    public function test_sem_chaves_segue_fluxo_manual(): void
    {
        config(['services.mercadopago.access_token' => null]);
        Http::fake();
        $r = $this->order('pix');
        $this->assertNull($r['order']['payment']);
        $this->assertNotNull($r['order']['payment_instructions']);
        Http::assertNothingSent();
    }

    public function test_estorno_cancela_e_devolve_estoque(): void
    {
        Http::fake(['*/v1/payments' => Http::response(['id' => 321, 'status' => 'pending'], 201)]);
        $n = $this->order('pix')['number'];
        Http::fake(['*/v1/payments/321' => Http::sequence()
            ->push(['id' => 321, 'status' => 'approved', 'external_reference' => $n, 'transaction_amount' => 107.9])
            ->push(['id' => 321, 'status' => 'refunded', 'external_reference' => $n, 'transaction_amount' => 107.9])]);
        $this->postJson('/api/store/webhooks/mercadopago', ['type' => 'payment', 'data' => ['id' => '321']], $this->signed('321'))->assertOk();
        $this->assertSame('2.0000', (string) $this->product->fresh()->stock_qty);
        $this->postJson('/api/store/webhooks/mercadopago', ['type' => 'payment', 'data' => ['id' => '321']], $this->signed('321'))->assertOk();
        $this->assertSame('cancelado', Order::withoutGlobalScopes()->first()->status);
        $this->assertSame('3.0000', (string) $this->product->fresh()->stock_qty);
    }

    public function test_painel_informa_configuracao_sem_expor_chaves(): void
    {
        Sanctum::actingAs($this->owner);
        $r = $this->getJson('/api/settings/store')->assertOk();
        $this->assertTrue($r->json('payments.mercadopago'));
        $this->assertStringNotContainsString('TEST-token', $r->getContent());
        $this->assertStringNotContainsString('segredo', $r->getContent());
    }
}
