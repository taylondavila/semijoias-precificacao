<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use App\Services\AccountSetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreBannersSeoTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['services.mercadopago.access_token' => null, 'store.public_url' => 'https://loja.example.com']);
        $this->owner = User::factory()->create();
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

    private function product(string $name = 'Colar Coração', array $extra = []): array
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/products', [
            'name' => $name, 'sku' => 'SKU-'.uniqid(), 'type' => 'revenda', 'purchase_cost' => 20,
            'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => 69.90,
            'category_id' => Category::where('name', 'Colares')->value('id'), 'store_active' => true, 'expense_ids' => [], ...$extra,
        ])->assertCreated()->json();
        Product::withoutGlobalScopes()->whereKey($r['id'])->update(['stock_qty' => 5]);

        return Product::withoutGlobalScopes()->find($r['id'])->toArray();
    }

    private function banner(array $data = []): array
    {
        Sanctum::actingAs($this->owner);

        return $this->post('/api/banners', ['image' => UploadedFile::fake()->image('b.jpg', 1920, 600), 'title' => 'Coleção Verão', ...$data],
            ['Accept' => 'application/json'])->assertCreated()->json();
    }

    public function test_banners_crud_ordem_e_somente_os_no_ar_aparecem_na_loja(): void
    {
        $a = $this->banner(['highlight' => 'Dourada', 'link' => '/loja/produtos']);
        $b = $this->banner(['title' => 'Dia das Mães', 'starts_at' => now()->addDay()->toIso8601String()]);
        $c = $this->banner(['title' => 'Black Friday']);
        $this->banner(['title' => 'Encerrado', 'ends_at' => now()->subHour()->toIso8601String(), 'starts_at' => now()->subDays(3)->toIso8601String()]);
        Storage::disk('public')->assertExists('banners/'.basename($a['image_url']));

        $this->putJson("/api/banners/{$c['id']}", ['active' => false])->assertOk()->assertJsonPath('active', false);
        $this->putJson('/api/banners/reorder', ['ids' => [$c['id'], $a['id'], $b['id']]])->assertOk()->assertJsonPath('0.id', $c['id']);
        $this->putJson("/api/banners/{$c['id']}", ['active' => true])->assertOk();

        // Link externo sem https e período invertido são recusados
        $this->putJson("/api/banners/{$a['id']}", ['link' => 'javascript:alert(1)'])->assertUnprocessable()->assertJsonValidationErrors('link');
        $this->putJson("/api/banners/{$a['id']}", ['starts_at' => '2026-12-10', 'ends_at' => '2026-12-01'])->assertUnprocessable()->assertJsonValidationErrors('ends_at');
        // Imagem pequena demais
        $this->post('/api/banners', ['image' => UploadedFile::fake()->image('p.jpg', 300, 100)], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        // Versão para celular e remoção dela
        $this->post("/api/banners/{$a['id']}/image", ['variant' => 'mobile', 'image' => UploadedFile::fake()->image('m.jpg', 800, 1000)], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('mobile_image_url', fn ($u) => str_contains((string) $u, '/storage/banners/'));
        $this->post("/api/banners/{$a['id']}/image", ['variant' => 'mobile', 'remove' => true], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('mobile_image_url', null);

        $this->guest();
        $home = $this->getJson('/api/store/home')->assertOk()->json('banners');
        $this->assertSame(['Black Friday', 'Coleção Verão'], array_column($home, 'title'));
        $this->assertArrayNotHasKey('image_path', $home[0]);

        // Outra conta não enxerga nem altera os banners da loja
        $other = User::factory()->create();
        Sanctum::actingAs($other);
        $this->getJson('/api/banners')->assertOk()->assertJsonCount(0);
        $this->deleteJson("/api/banners/{$a['id']}")->assertNotFound();

        Sanctum::actingAs($this->owner);
        $this->deleteJson("/api/banners/{$a['id']}")->assertNoContent();
        Storage::disk('public')->assertMissing('banners/'.basename($a['image_url']));
    }

    public function test_pagina_do_produto_tem_titulo_descricao_open_graph_e_dados_estruturados(): void
    {
        $p = $this->product('Colar "Coração" <Dourado>');
        $this->guest();
        $r = $this->get('/loja/luxo-semi-joias/produto/'.$p['slug'])->assertOk()->assertHeader('Content-Type', 'text/html; charset=UTF-8');
        $html = $r->getContent();
        $this->assertStringContainsString('<title>Colar &quot;Coração&quot; &lt;Dourado&gt; | Luxo Semi Joias</title>', $html);
        $this->assertStringContainsString('<meta name="robots" content="index, follow, max-image-preview:large" />', $html);
        $this->assertSame(1, substr_count($html, 'name="robots"'));
        $this->assertStringContainsString('<link rel="canonical" href="https://loja.example.com/loja/luxo-semi-joias/produto/'.$p['slug'].'" />', $html);
        $this->assertStringContainsString('<meta property="og:type" content="product" />', $html);
        $this->assertStringContainsString('<meta property="product:price:amount" content="69.90" />', $html);
        $this->assertMatchesRegularExpression('#<script type="application/ld\+json">(.+?)</script>#', $html);
        preg_match('#<script type="application/ld\+json">(.+?)</script>#', $html, $m);
        $this->assertStringNotContainsString('<Dourado>', $m[1]);
        $ld = json_decode($m[1], true);
        $this->assertSame('Product', $ld['@type']);
        $this->assertSame('BRL', $ld['offers']['priceCurrency']);
        $this->assertSame('https://schema.org/InStock', $ld['offers']['availability']);
        // Nunca expõe custo/margem
        $this->assertStringNotContainsStringIgnoringCase('purchase_cost', $html);
        $this->assertStringNotContainsString('"20', $m[1]);
    }

    public function test_paginas_privadas_e_inexistentes_nao_sao_indexadas(): void
    {
        $this->get('/loja/luxo-semi-joias/checkout')->assertOk()->assertSee('noindex, nofollow', false);
        $this->get('/loja/luxo-semi-joias/conta/pedidos/PED-1')->assertOk()->assertSee('noindex, nofollow', false);
        $this->get('/loja/luxo-semi-joias/produto/nao-existe')->assertNotFound()->assertSee('Página não encontrada', false)->assertSee('noindex', false);
        $this->get('/loja/luxo-semi-joias/categoria/nao-existe')->assertNotFound();
        $this->get('/loja/luxo-semi-joias/qualquer-coisa')->assertNotFound();
        $this->get('/loja/nao-existe-esta-loja')->assertNotFound()->assertSee('noindex', false);
        $this->get('/loja/luxo-semi-joias')->assertOk()->assertSee('"@type":"Store"', false)->assertSee('index, follow', false);
        $this->get('/loja/luxo-semi-joias/categoria/colares')->assertOk()->assertSee('<title>Colares | Luxo Semi Joias</title>', false);
    }

    public function test_titulo_e_descricao_da_loja_e_verificacao_do_google_vem_do_painel(): void
    {
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/store', ['config' => ['ga4_id' => 'UA-123'], 'store_name' => 'Luxo Semi Joias'])
            ->assertUnprocessable()->assertJsonValidationErrors('config.ga4_id');
        $this->putJson('/api/settings/store', ['config' => ['google_site_verification' => '"><script>']])
            ->assertUnprocessable()->assertJsonValidationErrors('config.google_site_verification');
        $this->putJson('/api/settings/store', ['store_enabled' => true, 'config' => [
            'seo_title' => 'Luxo Semi Joias | Semi joias banhadas a ouro', 'seo_description' => 'Brincos, colares e anéis com garantia.',
            'google_site_verification' => 'abc_DEF-123', 'ga4_id' => 'G-ABC123XYZ', 'meta_pixel_id' => '1234567890',
        ]])->assertOk();
        $this->guest();
        $this->get('/loja/luxo-semi-joias')->assertOk()
            ->assertSee('<title>Luxo Semi Joias | Semi joias banhadas a ouro</title>', false)
            ->assertSee('<meta name="description" content="Brincos, colares e anéis com garantia." />', false)
            ->assertSee('<meta name="google-site-verification" content="abc_DEF-123" />', false);
        $this->getJson('/api/store/config')->assertOk()
            ->assertJsonPath('analytics.ga4', 'G-ABC123XYZ')->assertJsonPath('analytics.meta_pixel', '1234567890');
    }

    public function test_sitemap_e_robots(): void
    {
        $p = $this->product();
        $hidden = $this->product('Pulseira Rascunho', ['store_active' => false]);
        $this->guest();
        $xml = $this->get('/sitemap.xml')->assertOk()->assertHeader('Content-Type', 'application/xml; charset=UTF-8')->getContent();
        $this->assertStringContainsString('<loc>https://loja.example.com/loja/luxo-semi-joias</loc>', $xml);
        $this->assertStringContainsString('<loc>https://loja.example.com/loja/luxo-semi-joias/produto/'.$p['slug'].'</loc>', $xml);
        $this->assertStringContainsString('<loc>https://loja.example.com/loja/luxo-semi-joias/categoria/colares</loc>', $xml);
        $this->assertStringNotContainsString($hidden['slug'], $xml);
        $this->assertNotFalse(simplexml_load_string($xml));

        $this->get('/robots.txt')->assertOk()
            ->assertSee('Sitemap: https://loja.example.com/sitemap.xml')->assertSee('Disallow: /loja/*/checkout')->assertSee('Allow: /loja/');
    }

    public function test_links_antigos_vao_para_a_loja_padrao(): void
    {
        $p = $this->product();
        $this->guest();
        $this->get('/loja')->assertRedirect('https://loja.example.com/loja/luxo-semi-joias');
        $this->get('/loja/produto/'.$p['slug'].'?utm_source=x')->assertStatus(301)
            ->assertRedirect('https://loja.example.com/loja/luxo-semi-joias/produto/'.$p['slug'].'?utm_source=x');
    }

    public function test_loja_fechada_bloqueia_indexacao(): void
    {
        Setting::withoutGlobalScopes()->where('user_id', $this->owner->id)->update(['store_enabled' => false]);
        $this->get('/robots.txt')->assertOk()->assertSee('Disallow: /')->assertDontSee('Sitemap:');
        $this->get('/sitemap.xml')->assertOk()->assertDontSee('<loc>', false);
        $this->get('/loja')->assertOk()->assertSee('noindex', false);
    }
}
