<?php

namespace Tests\Feature;

use App\Mail\StoreEmail;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreEmailTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutDefer();
        config(['services.mercadopago.access_token' => null, 'store.public_url' => 'https://loja.example.com']);
        Mail::fake();
        $this->owner = User::factory()->create(['email' => 'dona@example.com']);
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo Semi Joias', 'store_slug' => 'luxo-semi-joias']);
    }

    private function guest(): static
    {
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();
        $this->defaultHeaders = [];

        return $this;
    }

    private function order(): array
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', [
            'name' => 'Colar Coração', 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 69.90,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [],
        ])->assertCreated();
        Product::withoutGlobalScopes()->whereKey($r->json('id'))->update(['stock_qty' => 5]);
        $this->guest();

        return $this->postJson('/api/store/orders', [
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'cep' => '30510-000', 'street' => 'Rua dos Aimorés', 'number' => '123', 'district' => 'Funcionários',
            'city' => 'Belo Horizonte', 'state' => 'MG', 'shipping_id' => 'opcao-1', 'payment_method' => 'pix',
            'items' => [['id' => $r->json('id'), 'quantity' => 1]],
        ])->assertCreated()->json();
    }

    public function test_pedido_envia_confirmacao_para_cliente_e_aviso_para_loja(): void
    {
        $o = $this->order();
        Mail::assertSent(StoreEmail::class, 2);
        Mail::assertSent(StoreEmail::class, function (StoreEmail $m) use ($o) {
            if (! $m->hasTo('maria@example.com')) {
                return false;
            }
            $html = $m->render();
            $this->assertStringContainsString("Recebemos seu pedido {$o['number']}", $m->subjectLine);
            $this->assertStringContainsString('https://loja.example.com/loja/luxo-semi-joias/pedido/'.$o['number'].'?token='.$o['token'], $html);
            $this->assertStringContainsString('Colar Coração', $html);
            $this->assertStringNotContainsStringIgnoringCase('custo', $html);
            $this->assertStringNotContainsStringIgnoringCase('margem', $html);

            return true;
        });
        Mail::assertSent(StoreEmail::class, fn (StoreEmail $m) => $m->hasTo('dona@example.com') && $m->template === 'order-admin');
    }

    public function test_mudancas_de_status_avisam_a_cliente(): void
    {
        $o = $this->order();
        $id = Order::withoutGlobalScopes()->where('number', $o['number'])->value('id');
        Sanctum::actingAs($this->owner);

        $this->putJson("/api/orders/{$id}/status", ['status' => 'pago'])->assertOk();
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->template === 'order-paid' && $m->hasTo('maria@example.com'));

        $this->putJson("/api/orders/{$id}/status", ['status' => 'em_separacao'])->assertOk();
        $this->putJson("/api/orders/{$id}/status", ['status' => 'enviado'])->assertOk();
        $this->putJson("/api/orders/{$id}/status", ['status' => 'enviado', 'tracking_code' => 'BR123456789BR'])->assertOk();
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->template === 'order-shipped' && str_contains($m->render(), 'BR123456789BR'));
        $this->assertSame(2, Mail::sent(StoreEmail::class, fn ($m) => $m->template === 'order-shipped')->count());
        // Salvar de novo sem mudar nada não reenvia.
        $this->putJson("/api/orders/{$id}/status", ['status' => 'enviado', 'tracking_code' => 'BR123456789BR'])->assertOk();
        $this->assertSame(2, Mail::sent(StoreEmail::class, fn ($m) => $m->template === 'order-shipped')->count());

        $this->putJson("/api/orders/{$id}/status", ['status' => 'cancelado'])->assertOk();
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->template === 'order-cancelled');
        $this->assertSame(1, Mail::sent(StoreEmail::class, fn ($m) => $m->template === 'order-paid')->count());
    }

    public function test_loja_pode_desligar_emails_e_escolher_quem_recebe_aviso(): void
    {
        Sanctum::actingAs($this->owner);
        $cfg = $this->getJson('/api/settings/store')->assertOk()->assertJsonPath('emails.configured', false)->json('config');
        $this->putJson('/api/settings/store', ['store_enabled' => true, 'config' => [...$cfg, 'emails_enabled' => false, 'order_notify_email' => 'pedidos@luxo.com']])->assertOk();
        $this->guest();
        $this->order();
        Mail::assertSent(StoreEmail::class, 1);
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->hasTo('pedidos@luxo.com'));
        Mail::assertNotSent(StoreEmail::class, fn ($m) => $m->hasTo('maria@example.com'));
    }

    public function test_falha_no_smtp_nao_derruba_o_pedido(): void
    {
        Mail::shouldReceive('to')->andThrow(new \RuntimeException('SMTP fora do ar'));
        $this->order();
        $this->assertSame(1, Order::withoutGlobalScopes()->count());
    }

    public function test_esqueci_minha_senha(): void
    {
        $this->postJson('/api/store/account/register', ['name' => 'Maria Silva', 'email' => 'maria@example.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123'])->assertCreated();
        $old = $this->postJson('/api/store/account/login', ['email' => 'maria@example.com', 'password' => 'segredo123'])->json('token');

        // Mesma resposta para e-mail inexistente (não revela quem tem conta).
        $msg = $this->postJson('/api/store/account/forgot', ['email' => 'ninguem@example.com'])->assertOk()->json('message');
        $this->assertSame($msg, $this->postJson('/api/store/account/forgot', ['email' => 'MARIA@example.com'])->assertOk()->json('message'));
        Mail::assertSent(StoreEmail::class, 1);

        $url = null;
        Mail::assertSent(StoreEmail::class, function ($m) use (&$url) {
            $url = $m->data['url'];

            return $m->template === 'password-reset' && $m->hasTo('maria@example.com');
        });
        parse_str(parse_url($url, PHP_URL_QUERY), $q);
        $this->assertStringStartsWith('https://loja.example.com/loja/luxo-semi-joias/conta/redefinir', $url);
        $this->assertNotSame($q['token'], DB::table('customer_password_resets')->value('token_hash')); // guarda só o hash

        // Pedir de novo em seguida não manda outro e-mail.
        $this->postJson('/api/store/account/forgot', ['email' => 'maria@example.com'])->assertOk();
        Mail::assertSent(StoreEmail::class, 1);

        $this->postJson('/api/store/account/reset', ['email' => 'maria@example.com', 'token' => str_repeat('a', 64), 'password' => 'novasenha1', 'password_confirmation' => 'novasenha1'])
            ->assertStatus(422)->assertJsonValidationErrors('token');
        $new = $this->postJson('/api/store/account/reset', ['email' => 'maria@example.com', 'token' => $q['token'], 'password' => 'novasenha1', 'password_confirmation' => 'novasenha1'])
            ->assertOk()->json('token');
        $this->withToken($new)->getJson('/api/store/account')->assertOk();
        $this->guest();
        $this->withToken($old)->getJson('/api/store/account')->assertUnauthorized();
        $this->postJson('/api/store/account/login', ['email' => 'maria@example.com', 'password' => 'novasenha1'])->assertOk();
        // Link usado não serve de novo.
        $this->postJson('/api/store/account/reset', ['email' => 'maria@example.com', 'token' => $q['token'], 'password' => 'outra1234', 'password_confirmation' => 'outra1234'])->assertStatus(422);
    }

    public function test_link_de_senha_expira(): void
    {
        $this->postJson('/api/store/account/register', ['name' => 'Maria Silva', 'email' => 'maria@example.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123'])->assertCreated();
        $this->guest();
        $this->postJson('/api/store/account/forgot', ['email' => 'maria@example.com'])->assertOk();
        $url = Mail::sent(StoreEmail::class)->first()->data['url'];
        parse_str(parse_url($url, PHP_URL_QUERY), $q);
        DB::table('customer_password_resets')->update(['created_at' => now()->subMinutes(61)]);
        $this->postJson('/api/store/account/reset', ['email' => 'maria@example.com', 'token' => $q['token'], 'password' => 'novasenha1', 'password_confirmation' => 'novasenha1'])->assertStatus(422);
        $this->assertTrue(Customer::withoutGlobalScopes()->exists());
    }

    public function test_email_de_teste_exige_smtp_configurado(): void
    {
        Sanctum::actingAs($this->owner);
        $this->postJson('/api/settings/store/test-email')->assertStatus(422);
        config(['mail.default' => 'smtp']);
        $this->postJson('/api/settings/store/test-email')->assertOk();
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->hasTo('dona@example.com') && $m->template === 'test');
    }
}
