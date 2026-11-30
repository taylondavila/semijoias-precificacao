<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use App\Services\Store\DomainVerifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreCustomDomainTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.mercadopago.access_token' => null, 'store.public_url' => 'https://app.example.com']);
        $this->owner = User::factory()->create();
        app(AccountSetup::class)->run($this->owner);
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => true, 'store_name' => 'Brilho da Wan', 'store_slug' => 'brilho-da-wan']);
        // DNS falso: o domínio da loja e o do sistema apontam para o mesmo IP público.
        $this->app->instance(DomainVerifier::class, new class extends DomainVerifier
        {
            public static array $dns = ['www.brilhodawan.com.br' => ['203.0.113.10'], 'app.example.com' => ['203.0.113.10']];

            protected function resolve(string $host): array
            {
                return self::$dns[$host] ?? [];
            }
        });
    }

    private function guest(): static
    {
        Auth::forgetGuards();
        $this->defaultHeaders = [];

        return $this;
    }

    private function setting(): Setting
    {
        return Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->first();
    }

    private function product(): array
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', [
            'name' => 'Anel Solitário', 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 79.90,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [],
        ])->assertCreated()->json();
        Product::withoutGlobalScopes()->whereKey($r['id'])->update(['stock_qty' => 3]);

        return Product::withoutGlobalScopes()->find($r['id'])->toArray();
    }

    public function test_cadastra_e_valida_o_dominio(): void
    {
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/store/domain', ['domain' => 'não é domínio'])->assertUnprocessable()->assertJsonValidationErrors('domain');
        $this->putJson('/api/settings/store/domain', ['domain' => 'app.example.com'])->assertUnprocessable()->assertJsonValidationErrors('domain');
        $this->putJson('/api/settings/store/domain', ['domain' => 'loja.1l7ic4.easypanel.host'])->assertUnprocessable()->assertJsonValidationErrors('domain');

        $r = $this->putJson('/api/settings/store/domain', ['domain' => 'HTTPS://WWW.BrilhoDaWan.com.br/produtos'])->assertOk();
        $r->assertJsonPath('domain.host', 'www.brilhodawan.com.br')->assertJsonPath('domain.verified', false)
            ->assertJsonPath('domain.cname_target', 'app.example.com')
            ->assertJsonPath('store_url', 'https://app.example.com/loja/brilho-da-wan');
        $this->assertArrayNotHasKey('custom_domain_token', $this->getJson('/api/settings')->json());

        // Outra conta não pode usar o mesmo domínio (nem a versão sem www)
        $other = User::factory()->create();
        Sanctum::actingAs($other);
        $this->putJson('/api/settings/store/domain', ['domain' => 'brilhodawan.com.br'])->assertUnprocessable()->assertJsonValidationErrors('domain');

        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/store/domain', ['domain' => null])->assertOk()->assertJsonPath('domain.host', null);
    }

    public function test_verificacao_explica_o_que_falta_e_ativa_o_dominio(): void
    {
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/store/domain', ['domain' => 'www.semdns.com.br'])->assertOk();
        $this->postJson('/api/settings/store/domain/verify')->assertStatus(422)->assertJsonPath('message', fn ($m) => str_contains($m, 'ainda não aponta'));

        $this->putJson('/api/settings/store/domain', ['domain' => 'www.brilhodawan.com.br'])->assertOk();
        Http::fake(['https://www.brilhodawan.com.br/*' => Http::sequence()->pushFailedConnection()
            ->push(['token' => 'outro'])->push(['token' => $this->setting()->custom_domain_token])]);
        $this->postJson('/api/settings/store/domain/verify')->assertStatus(422)->assertJsonPath('message', fn ($m) => str_contains($m, 'Easypanel'));
        $this->postJson('/api/settings/store/domain/verify')->assertStatus(422)->assertJsonPath('message', fn ($m) => str_contains($m, 'não chega a esta loja'));
        $this->assertFalse($this->setting()->hasLiveDomain());

        $this->postJson('/api/settings/store/domain/verify')->assertOk()->assertJsonPath('domain.verified', true)
            ->assertJsonPath('store_url', 'https://www.brilhodawan.com.br');
    }

    public function test_endereco_de_verificacao_so_responde_no_dominio_da_loja(): void
    {
        $this->setting()->update(['custom_domain' => 'www.brilhodawan.com.br', 'custom_domain_token' => 'tok123']);
        $this->getJson('http://www.brilhodawan.com.br/api/store/domain-check')->assertOk()->assertJsonPath('token', 'tok123');
        $this->getJson('http://app.example.com/api/store/domain-check')->assertNotFound();
    }

    public function test_loja_funciona_na_raiz_do_dominio_proprio(): void
    {
        $p = $this->product();
        $this->setting()->update(['custom_domain' => 'www.brilhodawan.com.br', 'custom_domain_token' => 't', 'custom_domain_verified_at' => now()]);
        $this->guest();

        $home = $this->get('http://www.brilhodawan.com.br/')->assertOk()->getContent();
        $this->assertStringContainsString('<meta name="loja" content="brilho-da-wan" data-base="" />', $home);
        $this->assertStringContainsString('<link rel="canonical" href="https://www.brilhodawan.com.br" />', $home);
        $this->assertStringContainsString('index, follow', $home);

        $page = $this->get('http://www.brilhodawan.com.br/produto/'.$p['slug'])->assertOk()->getContent();
        $this->assertStringContainsString('<title>Anel Solitário | Brilho da Wan</title>', $page);
        $this->assertStringContainsString('"url":"https://www.brilhodawan.com.br/produto/'.$p['slug'].'"', $page);
        $this->get('http://www.brilhodawan.com.br/checkout')->assertOk()->assertSee('noindex, nofollow', false);
        $this->get('http://www.brilhodawan.com.br/nao-existe')->assertNotFound();

        // API da loja descobre a loja pelo domínio, mesmo sem o cabeçalho X-Loja
        $this->getJson('http://www.brilhodawan.com.br/api/store/config')->assertOk()->assertJsonPath('slug', 'brilho-da-wan');

        // Sem www vai para o endereço principal; /loja/... no domínio próprio vai para a raiz
        $this->get('http://brilhodawan.com.br/produtos?q=anel')->assertStatus(301)->assertRedirect('https://www.brilhodawan.com.br/produtos?q=anel');
        $this->get('http://www.brilhodawan.com.br/loja/brilho-da-wan/produtos')->assertStatus(301)->assertRedirect('https://www.brilhodawan.com.br/produtos');

        // O endereço antigo no domínio do sistema leva para o domínio próprio
        $this->get('http://app.example.com/loja/brilho-da-wan/produto/'.$p['slug'])->assertStatus(301)
            ->assertRedirect('https://www.brilhodawan.com.br/produto/'.$p['slug']);

        // Sitemap e robots próprios
        $xml = $this->get('http://www.brilhodawan.com.br/sitemap.xml')->assertOk()->getContent();
        $this->assertStringContainsString('<loc>https://www.brilhodawan.com.br/produto/'.$p['slug'].'</loc>', $xml);
        $this->assertStringNotContainsString('app.example.com', $xml);
        $this->assertStringNotContainsString('brilhodawan', $this->get('http://app.example.com/sitemap.xml')->getContent());
        $this->get('http://www.brilhodawan.com.br/robots.txt')->assertOk()->assertSee('Sitemap: https://www.brilhodawan.com.br/sitemap.xml')
            ->assertSee('Disallow: /checkout');
    }

    public function test_dominio_nao_verificado_funciona_mas_nao_e_indexado_e_painel_continua_no_dominio_do_sistema(): void
    {
        $this->setting()->update(['custom_domain' => 'www.brilhodawan.com.br', 'custom_domain_token' => 't']);
        $this->guest();
        $this->get('http://www.brilhodawan.com.br/')->assertOk()->assertSee('noindex', false)->assertSee('data-base=""', false);
        $this->get('http://www.brilhodawan.com.br/robots.txt')->assertSee('Disallow: /');
        // Enquanto não verifica, /loja/{slug} no sistema continua sendo a loja
        $this->get('http://app.example.com/loja/brilho-da-wan')->assertOk()->assertSee('data-base="/loja/brilho-da-wan"', false);
        // Telas do painel no domínio do sistema
        $this->get('http://app.example.com/')->assertOk()->assertDontSee('name="loja"', false);
        $this->get('http://app.example.com/produtos/12')->assertOk()->assertDontSee('name="loja"', false);
        $this->getJson('http://app.example.com/api/nao-existe')->assertNotFound();
    }
}
