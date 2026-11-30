<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreVisibilityTest extends TestCase
{
    use RefreshDatabase;

    private function account(string $email, bool $enabled, string $name): User
    {
        $u = User::factory()->create(['email' => $email]);
        app(AccountSetup::class)->run($u);
        $s = Setting::withoutGlobalScopes()->where('user_id', $u->id)->first();
        $s->update(['store_enabled' => $enabled, 'store_name' => $name, 'store_slug' => Setting::uniqueSlug($name, $s->id)]);

        return $u;
    }

    private function product(User $u, array $extra = []): array
    {
        Sanctum::actingAs($u);

        return $this->postJson('/api/products', [
            'name' => 'Anel Solitário', 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 59.90,
            'category_id' => Category::withoutGlobalScopes()->where('user_id', $u->id)->where('name', 'Anéis')->value('id'),
            'expense_ids' => [], ...$extra,
        ])->assertCreated()->json();
    }

    private function guest(): void
    {
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();
        $this->defaultHeaders = [];
    }

    public function test_cada_conta_tem_sua_loja(): void
    {
        $this->account('demo@semijoias.app', true, 'Loja Demo');
        $a = $this->account('dona@example.com', true, 'Minha Loja');
        $b = $this->account('outra@example.com', true, 'Brilho da Wan');
        $pa = $this->product($a, ['store_active' => true, 'name' => 'Anel da Dona']);
        $pb = $this->product($b, ['store_active' => true, 'name' => 'Brinco da Wan']);

        Sanctum::actingAs($b);
        $this->getJson('/api/settings/store')->assertOk()->assertJsonPath('store_slug', 'brilho-da-wan')
            ->assertJsonPath('store_url', fn ($u) => str_ends_with($u, '/loja/brilho-da-wan'));

        $this->guest();
        $this->getJson('/api/store/config', ['X-Loja' => 'minha-loja'])->assertOk()->assertJsonPath('store_name', 'Minha Loja')->assertJsonPath('slug', 'minha-loja');
        $this->getJson('/api/store/products', ['X-Loja' => 'minha-loja'])->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Anel da Dona');
        $this->getJson('/api/store/products', ['X-Loja' => 'brilho-da-wan'])->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Brinco da Wan');
        $this->getJson('/api/store/products/'.$pa['slug'], ['X-Loja' => 'brilho-da-wan'])->assertNotFound();
        $this->getJson('/api/store/config', ['X-Loja' => 'nao-existe'])->assertNotFound();
        // Sem loja no cabeçalho (links antigos): a conta real mais antiga, nunca a demo
        $this->getJson('/api/store/config')->assertOk()->assertJsonPath('store_name', 'Minha Loja');

        // Página da loja de cada conta
        $this->get('/loja/brilho-da-wan')->assertOk()->assertSee('Brilho da Wan', false);
        $this->get('/loja/brilho-da-wan/produto/'.$pb['slug'])->assertOk()->assertSee('Brinco da Wan', false);
        $this->get('/loja/brilho-da-wan/produto/'.$pa['slug'])->assertNotFound();

        // Conta de cliente vale só na loja onde foi criada
        $token = $this->postJson('/api/store/account/register', ['name' => 'Cliente Teste', 'email' => 'cli@example.com', 'password' => 'segredo123', 'password_confirmation' => 'segredo123'],
            ['X-Loja' => 'brilho-da-wan'])->assertCreated()->json('token');
        $this->getJson('/api/store/account', ['X-Loja' => 'brilho-da-wan', 'Authorization' => "Bearer {$token}"])->assertOk();
        $this->guest();
        $this->getJson('/api/store/account', ['X-Loja' => 'minha-loja', 'Authorization' => "Bearer {$token}"])->assertUnauthorized();
    }

    public function test_endereco_da_loja_pode_ser_trocado(): void
    {
        $a = $this->account('dona@example.com', true, 'Minha Loja');
        $this->account('outra@example.com', true, 'Outra Loja');
        Sanctum::actingAs($a);
        $base = ['store_enabled' => true, 'config' => ['payment_methods' => ['pix']]];
        $this->getJson('/api/settings/store')->assertOk();
        $this->putJson('/api/settings/store', [...$base, 'store_slug' => 'outra-loja'])->assertUnprocessable()->assertJsonValidationErrors('store_slug');
        $this->putJson('/api/settings/store', [...$base, 'store_slug' => 'produtos'])->assertUnprocessable()->assertJsonValidationErrors('store_slug');
        $this->putJson('/api/settings/store', [...$base, 'store_slug' => 'Com Espaço'])->assertUnprocessable()->assertJsonValidationErrors('store_slug');
        $this->putJson('/api/settings/store', [...$base, 'store_slug' => 'luxo-bh'])->assertOk()->assertJsonPath('store_slug', 'luxo-bh');
    }

    public function test_painel_explica_por_que_o_produto_nao_aparece(): void
    {
        $other = $this->account('outra@example.com', false, 'Minha Loja');

        // Não publicado e loja desligada
        $p = $this->product($other);
        $v = $this->getJson("/api/products/{$p['id']}")->assertOk()->json('store_visibility');
        $this->assertFalse($v['visible']);
        $this->assertStringContainsString('Publicar na loja', $v['issues'][0]);
        $this->assertStringContainsString('loja virtual está desligada', $v['issues'][1]);

        Setting::withoutGlobalScopes()->where('user_id', $other->id)->update(['store_enabled' => true]);
        $this->putJson("/api/products/{$p['id']}", [...$p, 'store_active' => true, 'expense_ids' => []])->assertOk();
        $v = $this->getJson("/api/products/{$p['id']}")->json('store_visibility');
        $this->assertTrue($v['visible'], json_encode($v));
        $this->assertStringContainsString('Sem estoque', $v['notes'][0]);
    }
}
