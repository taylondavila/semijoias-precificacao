<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreAccountTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.mercadopago.access_token' => null]);
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Luxo']);
    }

    private function guest(): static
    {
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();
        $this->defaultHeaders = [];

        return $this;
    }

    private function product(int $stock = 5): Product
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', [
            'name' => 'Peça '.uniqid(), 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 69.90,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [],
        ])->assertCreated();
        $p = Product::withoutGlobalScopes()->findOrFail($r->json('id'));
        $p->forceFill(['stock_qty' => $stock])->saveQuietly();
        $this->guest();

        return $p;
    }

    private function register(array $extra = []): string
    {
        return $this->postJson('/api/store/account/register', array_merge([
            'name' => 'Maria Silva', 'email' => 'Maria@Example.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123',
        ], $extra))->assertCreated()->json('token');
    }

    private function checkout(Product $p, array $extra = []): array
    {
        return $this->postJson('/api/store/orders', array_merge([
            'name' => 'Maria Silva', 'email' => 'maria@example.com', 'cpf' => '529.982.247-25', 'phone' => '(31) 99999-8888',
            'cep' => '30510-000', 'street' => 'Rua dos Aimorés', 'number' => '123', 'district' => 'Funcionários',
            'city' => 'Belo Horizonte', 'state' => 'MG', 'shipping_id' => 'opcao-1', 'payment_method' => 'pix',
            'items' => [['id' => $p->id, 'quantity' => 1]],
        ], $extra))->assertCreated()->json();
    }

    public function test_cadastro_login_e_perfil(): void
    {
        $token = $this->register(['marketing_opt_in' => true]);
        $this->withToken($token)->getJson('/api/store/account')->assertOk()
            ->assertJsonPath('email', 'maria@example.com')->assertJsonPath('marketing_opt_in', true)->assertJsonMissingPath('password');
        $this->guest();

        $this->postJson('/api/store/account/register', ['name' => 'Outra Maria', 'email' => 'MARIA@example.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123'])
            ->assertStatus(422)->assertJsonValidationErrors('email');
        $this->postJson('/api/store/account/register', ['name' => 'Ana', 'email' => 'ana@example.com', 'password' => 'curta', 'password_confirmation' => 'curta'])
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'password']);
        $this->postJson('/api/store/account/login', ['email' => 'maria@example.com', 'password' => 'errada123'])->assertStatus(422);
        $this->postJson('/api/store/account/login', ['email' => ' MARIA@example.com', 'password' => 'segredo123'])->assertOk()->assertJsonStructure(['token']);

        $this->getJson('/api/store/account')->assertUnauthorized();
        $this->withToken('1|invalido')->getJson('/api/store/account')->assertUnauthorized();
    }

    public function test_token_da_cliente_nao_abre_o_painel_e_vice_versa(): void
    {
        $token = $this->register();
        $this->withToken($token)->getJson('/api/products')->assertUnauthorized();
        $this->withToken($token)->getJson('/api/customers')->assertUnauthorized();
        $this->guest();

        $admin = $this->owner->createToken('web')->plainTextToken;
        $this->withToken($admin)->getJson('/api/store/account')->assertUnauthorized();
    }

    public function test_compra_logada_vincula_pedido_e_salva_endereco(): void
    {
        $p = $this->product();
        $token = $this->register();
        $o = $this->withToken($token)->checkout($p);
        $this->assertNotNull(Order::withoutGlobalScopes()->where('number', $o['number'])->value('customer_id'));

        $me = $this->withToken($token)->getJson('/api/store/account')->json();
        $this->assertSame('52998224725', $me['cpf']);
        $this->assertCount(1, $me['addresses']);
        $this->assertTrue($me['addresses'][0]['is_default']);
        $this->assertSame('30510-000', $me['addresses'][0]['cep']);

        // Mesmo endereço não duplica.
        $this->withToken($token)->checkout($p);
        $this->assertCount(1, $this->withToken($token)->getJson('/api/store/account')->json('addresses'));

        $list = $this->withToken($token)->getJson('/api/store/account/orders')->assertOk()->json();
        $this->assertSame(2, $list['total']);
        $this->assertSame($o['number'], $list['data'][1]['number']);
        $this->assertSame($o['token'], $list['data'][1]['token']);
        $this->assertStringNotContainsString('cost', json_encode($list));
        $this->withToken($token)->getJson("/api/store/account/orders/{$o['number']}")->assertOk()->assertJsonPath('total', $o['order']['total']);
        $this->guest();

        // Outra cliente não vê.
        $other = $this->register(['email' => 'ana@example.com', 'name' => 'Ana Souza']);
        $this->withToken($other)->getJson("/api/store/account/orders/{$o['number']}")->assertNotFound();
        $this->assertSame(0, $this->withToken($other)->getJson('/api/store/account/orders')->json('total'));
    }

    public function test_compra_sem_login_nao_vincula_e_cadastro_pela_pagina_do_pedido_vincula_so_com_token(): void
    {
        $p = $this->product();
        $o = $this->checkout($p);
        $this->assertNull(Order::withoutGlobalScopes()->where('number', $o['number'])->value('customer_id'));

        // Token errado: cria a conta mas não vincula.
        $t1 = $this->register(['email' => 'golpe@example.com', 'order_number' => $o['number'], 'order_token' => 'x']);
        $this->assertSame(0, $this->withToken($t1)->getJson('/api/store/account/orders')->json('total'));
        $this->guest();

        $t2 = $this->register(['order_number' => $o['number'], 'order_token' => $o['token']]);
        $this->assertSame(1, $this->withToken($t2)->getJson('/api/store/account/orders')->json('total'));
        $me = $this->withToken($t2)->getJson('/api/store/account')->json();
        $this->assertSame('31999998888', $me['phone']);
        $this->assertCount(1, $me['addresses']);
        $this->assertSame('30510-000', $me['addresses'][0]['cep']);
    }

    public function test_enderecos_dados_senha_e_exclusao(): void
    {
        $p = $this->product();
        $token = $this->register();
        $addr = ['cep' => '01310100', 'street' => 'Av. Paulista', 'number' => '1000', 'district' => 'Bela Vista', 'city' => 'São Paulo', 'state' => 'sp'];
        $this->withToken($token)->postJson('/api/store/account/addresses', $addr)->assertCreated()->assertJsonPath('addresses.0.cep', '01310-100');
        $me = $this->withToken($token)->postJson('/api/store/account/addresses', [...$addr, 'number' => '2000', 'is_default' => true])->json();
        $this->assertSame('2000', $me['addresses'][0]['number']);
        $this->assertSame([true, false], array_column($me['addresses'], 'is_default'));
        $first = $me['addresses'][0]['id'];
        $me = $this->withToken($token)->deleteJson("/api/store/account/addresses/{$first}")->assertOk()->json();
        $this->assertTrue($me['addresses'][0]['is_default']);
        $this->withToken($token)->postJson('/api/store/account/addresses', [...$addr, 'cep' => '123'])->assertStatus(422);

        // Dados: trocar e-mail pede a senha atual.
        $this->withToken($token)->putJson('/api/store/account', ['name' => 'Maria S. Lima', 'email' => 'nova@example.com'])->assertStatus(422)->assertJsonValidationErrors('current_password');
        $this->withToken($token)->putJson('/api/store/account', ['name' => 'Maria S. Lima', 'email' => 'nova@example.com', 'current_password' => 'segredo123', 'cpf' => '111.111.111-11'])
            ->assertStatus(422)->assertJsonValidationErrors('cpf');
        $this->withToken($token)->putJson('/api/store/account', ['name' => 'Maria S. Lima', 'email' => 'nova@example.com', 'current_password' => 'segredo123', 'birth_date' => '1990-05-20'])
            ->assertOk()->assertJsonPath('email', 'nova@example.com')->assertJsonPath('birth_date', '1990-05-20');

        // Senha: derruba os outros aparelhos.
        $this->guest();
        $other = $this->postJson('/api/store/account/login', ['email' => 'nova@example.com', 'password' => 'segredo123'])->json('token');
        $this->withToken($token)->putJson('/api/store/account/password', ['current_password' => 'errada', 'password' => 'novasenha1', 'password_confirmation' => 'novasenha1'])->assertStatus(422);
        $this->withToken($token)->putJson('/api/store/account/password', ['current_password' => 'segredo123', 'password' => 'novasenha1', 'password_confirmation' => 'novasenha1'])->assertNoContent();
        $this->guest();
        $this->withToken($other)->getJson('/api/store/account')->assertUnauthorized();
        $this->withToken($token)->getJson('/api/store/account')->assertOk();

        // Exclusão: o pedido fica com a loja, sem vínculo.
        $o = $this->withToken($token)->checkout($p);
        $this->withToken($token)->postJson('/api/store/account/delete', ['password' => 'x'])->assertStatus(422);
        $this->withToken($token)->postJson('/api/store/account/delete', ['password' => 'novasenha1'])->assertNoContent();
        $this->assertSame(0, Customer::withoutGlobalScopes()->count());
        $this->assertNull(Order::withoutGlobalScopes()->where('number', $o['number'])->value('customer_id'));
        $this->guest();
        $this->withToken($token)->getJson('/api/store/account')->assertUnauthorized();
    }

    public function test_logout_e_token_expirado(): void
    {
        $token = $this->register();
        $this->withToken($token)->postJson('/api/store/account/logout')->assertNoContent();
        $this->guest();
        $this->withToken($token)->getJson('/api/store/account')->assertUnauthorized();

        $t2 = $this->postJson('/api/store/account/login', ['email' => 'maria@example.com', 'password' => 'segredo123'])->json('token');
        \Laravel\Sanctum\PersonalAccessToken::query()->update(['expires_at' => now()->subMinute()]);
        $this->withToken($t2)->getJson('/api/store/account')->assertUnauthorized();
    }

    public function test_painel_lista_clientes_so_da_propria_loja(): void
    {
        $p = $this->product();
        $token = $this->register();
        $this->withToken($token)->checkout($p);
        $this->guest();

        Sanctum::actingAs($this->owner);
        $r = $this->getJson('/api/customers?search=maria')->assertOk()->assertJsonPath('total', 1)->json('data.0');
        $this->assertSame(1, $r['orders_count']);
        $this->assertSame('0.00', $r['total_spent']); // ainda não pago
        $this->getJson("/api/customers/{$r['id']}")->assertOk()->assertJsonCount(1, 'orders')->assertJsonMissingPath('password');

        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/customers')->assertOk()->assertJsonPath('total', 0);
        $this->getJson("/api/customers/{$r['id']}")->assertNotFound();
    }
}
