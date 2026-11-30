<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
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
        Setting::withoutGlobalScopes()->where('user_id', $u->id)->update(['store_enabled' => $enabled, 'store_name' => $name]);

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

    public function test_loja_de_conta_real_tem_prioridade_sobre_a_demo(): void
    {
        $this->account('demo@semijoias.app', true, 'Loja Demo');
        $real = $this->account('dona@example.com', true, 'Minha Loja');
        $p = $this->product($real, ['store_active' => true]);
        Product::withoutGlobalScopes()->whereKey($p['id'])->update(['stock_qty' => 3]);

        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/store/config')->assertOk()->assertJsonPath('store_name', 'Minha Loja');
        $this->getJson('/api/store/products')->assertOk()->assertJsonPath('data.0.name', 'Anel Solitário');
    }

    public function test_painel_explica_por_que_o_produto_nao_aparece(): void
    {
        $demo = $this->account('demo@semijoias.app', true, 'Loja Demo');
        $other = $this->account('outra@example.com', false, 'Minha Loja');

        // Não publicado e loja desligada
        $p = $this->product($other);
        $v = $this->getJson("/api/products/{$p['id']}")->assertOk()->json('store_visibility');
        $this->assertFalse($v['visible']);
        $this->assertStringContainsString('Publicar na loja', $v['issues'][0]);
        $this->assertStringContainsString('loja virtual está desligada', $v['issues'][1]);
        $this->getJson('/api/settings/store')->assertOk()->assertJsonPath('public_store.mine', false)->assertJsonPath('public_store.other_name', 'Loja Demo');

        // Publicado, loja ligada: agora é a loja pública (tem prioridade sobre a demo)
        Setting::withoutGlobalScopes()->where('user_id', $other->id)->update(['store_enabled' => true]);
        app()->forgetInstance(\App\Services\StoreContext::class);
        $this->putJson("/api/products/{$p['id']}", [...$p, 'store_active' => true, 'expense_ids' => []])->assertOk();
        $v = $this->getJson("/api/products/{$p['id']}")->json('store_visibility');
        $this->assertTrue($v['visible'], json_encode($v));
        $this->assertStringContainsString('Sem estoque', $v['notes'][0]);

        // Na conta demo, o painel avisa que a loja pública é de outra conta
        Sanctum::actingAs($demo);
        $d = $this->product($demo, ['store_active' => true]);
        $v = $this->getJson("/api/products/{$d['id']}")->json('store_visibility');
        $this->assertFalse($v['visible']);
        $this->assertStringContainsString('outra conta (Minha Loja)', $v['issues'][0]);
    }
}
