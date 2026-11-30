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

class StoreCatalogTest extends TestCase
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

    /** Cria produto de revenda com preço manual (sem depender de materiais). */
    private function product(array $attrs = [], string $category = 'Colares'): Product
    {
        Sanctum::actingAs($this->owner);
        $catId = Category::where('name', $category)->value('id');
        $r = $this->postJson('/api/products', array_merge([
            'name' => 'Colar Coração', 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 69.90, 'category_id' => $catId,
            'store_active' => true, 'expense_ids' => [],
        ], $attrs))->assertCreated();
        $p = Product::withoutGlobalScopes()->findOrFail($r->json('id'));
        $p->forceFill(['stock_qty' => $attrs['stock'] ?? 5])->saveQuietly();
        Auth::forgetGuards();
        $this->app['auth']->forgetGuards();

        return $p;
    }

    private function guest(): static
    {
        $this->app['auth']->forgetGuards();

        return $this;
    }

    public function test_catalogo_nao_expoe_custo_nem_margem(): void
    {
        $p = $this->product();
        $list = $this->guest()->getJson('/api/store/products')->assertOk();
        $json = json_encode($list->json());
        foreach (['unit_cost', 'purchase_cost', 'material_cost', 'unit_profit', 'real_margin', 'profit_rate', 'stock_qty', 'additional_cost'] as $secret) {
            $this->assertStringNotContainsString("\"$secret\"", $json);
        }
        $detail = json_encode($this->getJson("/api/store/products/{$p->slug}")->assertOk()->json());
        foreach (['unit_cost', 'purchase_cost', 'unit_profit', 'real_margin', 'notes', 'supplier'] as $secret) {
            $this->assertStringNotContainsString("\"$secret\"", $detail);
        }
    }

    public function test_preco_promocional_desconto_e_parcelas(): void
    {
        $p = $this->product(['promo_price' => 55.90]);
        $item = $this->guest()->getJson("/api/store/products/{$p->slug}")->assertOk()->json();
        $this->assertSame('55.90', $item['price']);
        $this->assertSame('69.90', $item['original_price']);
        $this->assertSame(20, $item['discount_pct']);
        $this->assertSame(6, $item['installments']['count']);
        $this->assertSame('9.32', $item['installments']['value']);
    }

    public function test_promocao_fora_do_periodo_nao_vale(): void
    {
        $p = $this->product(['promo_price' => 50, 'promo_starts_at' => now()->addDay()->toDateTimeString()]);
        $item = $this->guest()->getJson("/api/store/products/{$p->slug}")->json();
        $this->assertSame('69.90', $item['price']);
        $this->assertNull($item['original_price']);
    }

    public function test_produto_inativo_ou_de_outra_conta_nao_aparece(): void
    {
        $this->product(['name' => 'Visível']);
        $this->product(['name' => 'Oculto', 'store_active' => false]);
        $other = User::factory()->create();
        app(AccountSetup::class)->run($other);
        Sanctum::actingAs($other);
        $this->postJson('/api/products', ['name' => 'De outra loja', 'sku' => 'X1', 'type' => 'revenda', 'purchase_cost' => 1, 'manual_price' => 10, 'store_active' => true, 'expense_ids' => []])->assertCreated();

        $names = collect($this->guest()->getJson('/api/store/products')->json('data'))->pluck('name');
        $this->assertEquals(['Visível'], $names->all());
        $this->getJson('/api/store/products/oculto')->assertNotFound();
    }

    public function test_filtros_e_ordenacao(): void
    {
        $this->product(['name' => 'Colar A', 'manual_price' => 100]);
        $this->product(['name' => 'Colar B', 'manual_price' => 50, 'promo_price' => 35]);
        $this->product(['name' => 'Brinco C', 'manual_price' => 40, 'stock' => 0], 'Brincos');

        $this->guest();
        $asc = collect($this->getJson('/api/store/products?ordem=menor_preco')->json('data'))->pluck('name')->all();
        $this->assertEquals(['Colar B', 'Brinco C', 'Colar A'], $asc);

        $this->assertCount(2, $this->getJson('/api/store/products?categoria=colares')->json('data'));
        $this->assertCount(1, $this->getJson('/api/store/products?promocao=1')->json('data'));
        $this->assertCount(1, $this->getJson('/api/store/products?desconto_min=30')->json('data'));
        $this->assertCount(0, $this->getJson('/api/store/products?desconto_min=40')->json('data'));
        $this->assertCount(2, $this->getJson('/api/store/products?disponivel=1')->json('data'));
        $this->assertCount(2, $this->getJson('/api/store/products?preco_min=36&preco_max=100')->json('data'));
        $this->assertCount(1, $this->getJson('/api/store/products?q=brinco')->json('data'));

        $r = $this->getJson('/api/store/products?categoria=colares')->json();
        $facets = collect($r['facets']['categories'])->keyBy('slug');
        $this->assertSame(2, $facets['colares']['count']);
        $this->assertSame(1, $facets['brincos']['count']);
    }

    public function test_indisponivel_e_pre_venda(): void
    {
        $p = $this->product(['stock' => 0]);
        $item = $this->guest()->getJson("/api/store/products/{$p->slug}")->json();
        $this->assertFalse($item['available']);
        $this->assertSame(0, $item['max_quantity']);

        $q = $this->product(['name' => 'Encomenda', 'stock' => 0, 'allow_preorder' => true]);
        $item = $this->guest()->getJson("/api/store/products/{$q->slug}")->json();
        $this->assertTrue($item['available']);
        $this->assertTrue($item['preorder']);
    }

    public function test_config_e_frete(): void
    {
        $this->product();
        $cfg = $this->guest()->getJson('/api/store/config')->assertOk()->json();
        $this->assertSame('Luxo Semi Joias', $cfg['store_name']);
        $this->assertSame(['Colares'], collect($cfg['categories'])->pluck('name')->all());

        $q = $this->postJson('/api/store/shipping', ['cep' => '30510-000', 'subtotal' => 98.30])->assertOk()->json();
        $this->assertSame('12.90', $q['options'][0]['price']);
        $this->assertSame('100.70', $q['remaining_for_free']);
        $free = $this->postJson('/api/store/shipping', ['cep' => '30510000', 'subtotal' => 250])->json();
        $this->assertSame('0.00', $free['options'][0]['price']);
        $this->assertTrue($free['options'][0]['free']);
        $this->postJson('/api/store/shipping', ['cep' => '123'])->assertUnprocessable();
    }

    public function test_loja_desativada_responde_404(): void
    {
        Setting::withoutGlobalScopes()->update(['store_enabled' => false]);
        $this->guest()->getJson('/api/store/config')->assertNotFound();
    }

    public function test_admin_configura_loja_e_promocao_entra_no_historico(): void
    {
        $p = $this->product();
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/store', [
            'store_enabled' => true,
            'config' => ['whatsapp' => '(31) 99999-8888', 'promo_messages' => ['Frete grátis', ''], 'max_installments' => 3],
        ])->assertOk()->assertJsonPath('config.whatsapp', '31999998888')->assertJsonPath('config.promo_messages', ['Frete grátis']);

        $full = $this->getJson("/api/products/{$p->id}")->json();
        $payload = array_merge($full, ['promo_price' => 59.90, 'expense_ids' => [], 'components' => []]);
        $this->putJson("/api/products/{$p->id}", $payload)->assertOk();
        $this->assertDatabaseHas('price_histories', ['item_id' => $p->id, 'new_price' => '59.90', 'reason' => 'Preço promocional da loja']);

        $item = $this->guest()->getJson("/api/store/products/{$p->slug}")->json();
        $this->assertSame(3, $item['installments']['count']);
    }

    public function test_galeria_de_imagens(): void
    {
        \Illuminate\Support\Facades\Storage::fake('public');
        $p = $this->product();
        Sanctum::actingAs($this->owner);
        $imgs = $this->post("/api/products/{$p->id}/images", ['images' => [
            \Illuminate\Http\UploadedFile::fake()->image('a.jpg'), \Illuminate\Http\UploadedFile::fake()->image('b.png'),
        ]], ['Accept' => 'application/json'])->assertOk()->json();
        $this->assertCount(2, $imgs);
        $this->deleteJson("/api/products/{$p->id}/images/{$imgs[0]['id']}")->assertOk()->assertJsonCount(1);

        $detail = $this->guest()->getJson("/api/store/products/{$p->slug}")->json();
        $this->assertCount(1, $detail['images']);
    }
}
