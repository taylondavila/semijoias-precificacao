<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\Setting;
use App\Services\Store\StoreMail;
use App\Services\StoreContext;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * Entrega a página da loja (o mesmo app React) já com título, descrição,
 * Open Graph e dados estruturados no HTML, para o Google e para a prévia
 * de links no WhatsApp/Instagram. Também gera o sitemap.xml e o robots.txt.
 */
class StorePageController extends Controller
{
    private const PRIVATE = ['carrinho', 'checkout', 'conta', 'pedido', 'favoritos', 'rastreio'];

    private const PAGES = [
        'contato' => 'Fale Conosco',
        'trocas-e-devolucoes' => 'Trocas e Devoluções',
        'privacidade' => 'Política de Privacidade',
        'termos' => 'Termos de Uso',
    ];

    public function __construct(private StoreContext $store) {}

    private function shell(): string
    {
        $file = public_path('index.html');

        return is_file($file) ? (string) file_get_contents($file)
            : '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8" /><title>Loja</title><meta name="robots" content="noindex, nofollow" /></head><body><div id="root"></div></body></html>';
    }

    public function page(Request $request, ?string $path = null): Response|\Illuminate\Http\RedirectResponse
    {
        $path = trim((string) $path, '/');
        $seg = $path === '' ? [] : explode('/', $path);
        $first = $seg[0] ?? '';
        $qs = $request->getQueryString();

        // No domínio próprio a loja fica na raiz: /loja/{slug}/produtos → /produtos.
        if ($own = StoreContext::forHost($request->getHost())) {
            $rest = $first === $own->store_slug ? implode('/', array_slice($seg, 1)) : '';

            return redirect('https://'.$request->getHost().'/'.$rest.($qs ? '?'.$qs : ''), 301);
        }

        // /loja e links antigos (/loja/produto/...) vão para a loja padrão.
        if ($first === '' || in_array($first, Setting::RESERVED_SLUGS, true)) {
            $default = $this->store->defaultStore();
            if (! $default || ! $default->store_enabled) {
                return $this->html($this->shell(), $first === '' ? 200 : 404);
            }

            return redirect(StoreContext::storeUrl($default, $path === '' ? '' : '/'.$path).($qs ? '?'.$qs : ''), $first === '' ? 302 : 301);
        }

        $this->store->useSlug(preg_match('/^[a-z0-9-]{1,60}$/i', $first) ? $first : '-');
        $s = $this->store->settings();
        if (! $s) {
            return $this->html($this->inject($this->shell(), ['title' => 'Loja não encontrada', 'description' => '', 'image' => null, 'type' => 'website',
                'index' => false, 'jsonld' => null, 'url' => StoreMail::publicUrl('/loja/'.$first), 'verification' => null]), 404);
        }
        $seg = array_slice($seg, 1);
        // Loja com domínio próprio verificado: o endereço antigo leva para o novo.
        if ($s->hasLiveDomain()) {
            return redirect(StoreContext::storeUrl($s, $seg ? '/'.implode('/', $seg) : '').($qs ? '?'.$qs : ''), 301);
        }

        return $this->render($s, $seg, '/loja/'.$s->store_slug);
    }

    /** Qualquer outro endereço: a loja, se o domínio for de uma loja; senão, o painel (app React). */
    public function other(Request $request, ?string $path = null): Response|\Illuminate\Http\RedirectResponse
    {
        abort_if($request->is('api/*'), 404);
        $own = StoreContext::forHost($request->getHost());
        if (! $own) {
            abort_unless($request->isMethod('GET') || $request->isMethod('HEAD'), 404);

            return $this->html($this->shell(), 200);
        }
        abort_unless($request->isMethod('GET') || $request->isMethod('HEAD'), 405);
        $path = trim((string) ($path ?? $request->path()), '/');
        // Sempre no endereço principal escolhido (com ou sem www).
        if ($own->hasLiveDomain() && StoreContext::normalizeHost($request->getHost()) !== $own->custom_domain) {
            $qs = $request->getQueryString();

            return redirect(StoreContext::storeUrl($own, $path === '' ? '' : '/'.$path).($qs ? '?'.$qs : ''), 301);
        }
        $this->store->use($own);

        return $this->render($own, $path === '' ? [] : explode('/', $path), '');
    }

    /** Página da loja $s; $seg são as partes do endereço depois da raiz da loja. */
    private function render(Setting $s, array $seg, string $base): Response
    {
        $path = implode('/', $seg);
        $cfg = $this->store->config($s);
        $name = $s->store_name ?: config('app.name');

        $meta = [
            'title' => $cfg['seo_title'] ?: "{$name} | Semi joias",
            'description' => $cfg['seo_description'] ?: ($cfg['hero']['subtitle'] ?? ''),
            'image' => app(CatalogController::class)->banners()[0]['image'] ?? $s->logo_url,
            'type' => 'website',
            // Domínio ainda não verificado: funciona, mas não é indexado.
            'index' => $base !== '' || $s->hasLiveDomain(),
            'jsonld' => null,
            'status' => 200,
        ];

        $first = $seg[0] ?? '';
        if ($first === '') {
            $meta['jsonld'] = ['@context' => 'https://schema.org', '@type' => 'Store', 'name' => $name, 'url' => StoreContext::storeUrl($s),
                'image' => $s->logo_url, 'description' => $meta['description'] ?: null];
        } elseif ($first === 'produtos' && count($seg) === 1) {
            $meta['title'] = "Todas as peças | {$name}";
        } elseif ($first === 'categoria' && count($seg) === 2) {
            $c = Category::withoutGlobalScopes()->where('user_id', $s->user_id)->where('store_visible', true)->where('slug', $seg[1])->first();
            if ($c) {
                $meta['title'] = "{$c->name} | {$name}";
                $meta['description'] = "{$c->name} em semi joia com acabamento de alta qualidade. Compre online na {$name}.";
            } else {
                $meta = $this->notFound($meta, $name);
            }
        } elseif ($first === 'produto' && count($seg) === 2) {
            try {
                $p = app(CatalogController::class)->show($seg[1]);
                $meta['title'] = "{$p['seo_title']} | {$name}";
                $meta['description'] = $p['seo_description'] ?: "{$p['name']} na {$name}.";
                $meta['image'] = $p['images'][0]['url'] ?? $meta['image'];
                $meta['type'] = 'product';
                $meta['price'] = $p['price'];
                $meta['jsonld'] = [
                    '@context' => 'https://schema.org', '@type' => 'Product', 'name' => $p['name'], 'sku' => $p['sku'],
                    'image' => array_column($p['images'], 'url'), 'description' => $meta['description'],
                    'brand' => ['@type' => 'Brand', 'name' => $name],
                    'category' => $p['category']['name'] ?? null,
                    'offers' => [
                        '@type' => 'Offer', 'priceCurrency' => 'BRL', 'price' => $p['price'], 'url' => StoreContext::storeUrl($s, '/produto/'.$p['slug']),
                        'availability' => $p['available'] ? ($p['preorder'] ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock') : 'https://schema.org/OutOfStock',
                        'itemCondition' => 'https://schema.org/NewCondition',
                    ],
                ];
            } catch (HttpExceptionInterface) {
                $meta = $this->notFound($meta, $name);
            }
        } elseif (isset(self::PAGES[$first]) && count($seg) === 1) {
            $meta['title'] = self::PAGES[$first]." | {$name}";
        } elseif (in_array($first, self::PRIVATE, true)) {
            $meta['index'] = false;
            $meta['title'] = $name;
        } else {
            $meta = $this->notFound($meta, $name);
        }

        $meta['url'] = StoreContext::storeUrl($s, $path === '' ? '' : '/'.$path);
        $meta['verification'] = $cfg['google_site_verification'] ?? null;
        $meta['store'] = ['slug' => $s->store_slug, 'base' => $base];

        return $this->html($this->inject($this->shell(), $meta), $meta['status']);
    }

    private function notFound(array $meta, string $name): array
    {
        return [...$meta, 'title' => "Página não encontrada | {$name}", 'index' => false, 'status' => 404, 'jsonld' => null];
    }

    private function inject(string $html, array $m): string
    {
        $e = fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $desc = str((string) $m['description'])->squish()->limit(300)->toString();
        $tags = [
            '<meta name="robots" content="'.($m['index'] ? 'index, follow, max-image-preview:large' : 'noindex, nofollow').'" />',
            $desc !== '' ? '<meta name="description" content="'.$e($desc).'" />' : null,
            $m['index'] ? '<link rel="canonical" href="'.$e($m['url']).'" />' : null,
            '<meta property="og:site_name" content="'.$e(str($m['title'])->afterLast(' | ')).'" />',
            '<meta property="og:title" content="'.$e($m['title']).'" />',
            $desc !== '' ? '<meta property="og:description" content="'.$e($desc).'" />' : null,
            '<meta property="og:type" content="'.$e($m['type']).'" />',
            '<meta property="og:url" content="'.$e($m['url']).'" />',
            '<meta property="og:locale" content="pt_BR" />',
            $m['image'] ? '<meta property="og:image" content="'.$e($m['image']).'" />' : null,
            isset($m['price']) ? '<meta property="product:price:amount" content="'.$e($m['price']).'" /><meta property="product:price:currency" content="BRL" />' : null,
            '<meta name="twitter:card" content="'.($m['image'] ? 'summary_large_image' : 'summary').'" />',
            $m['verification'] ? '<meta name="google-site-verification" content="'.$e($m['verification']).'" />' : null,
            isset($m['store']) ? '<meta name="loja" content="'.$e($m['store']['slug']).'" data-base="'.$e($m['store']['base']).'" />' : null,
            $m['jsonld'] ? '<script type="application/ld+json">'.json_encode(array_filter($m['jsonld'], fn ($v) => $v !== null),
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP).'</script>' : null,
        ];
        $html = preg_replace('#<meta\s+name="(robots|description)"[^>]*>\s*#i', '', $html);
        $html = preg_replace('#<title>.*?</title>#s', '<title>'.$e($m['title']).'</title>', $html, 1);
        $html = preg_replace('#(<meta\s+name="theme-color"\s+content=")[^"]*#', '${1}#3e0a19', $html, 1);

        return str_replace('</head>', '    '.implode("\n    ", array_filter($tags))."\n  </head>", $html);
    }

    private function html(string $body, int $status): Response
    {
        return response($body, $status)->header('Content-Type', 'text/html; charset=UTF-8')->header('Cache-Control', 'no-cache');
    }

    /** Lojas no ar no domínio principal (as com domínio próprio verificado têm o próprio sitemap). */
    private function liveStores()
    {
        return Setting::withoutGlobalScopes()->where('store_enabled', true)
            ->where(fn ($q) => $q->whereNull('custom_domain')->orWhereNull('custom_domain_verified_at'))->orderBy('id')->get();
    }

    public function sitemap(Request $request): Response
    {
        $own = StoreContext::forHost($request->getHost());
        $urls = [];
        foreach ($own ? ($own->hasLiveDomain() ? [$own] : []) : $this->liveStores() as $s) {
            $add = function (string $path, $lastmod = null, string $priority = '0.5') use (&$urls, $s) {
                $urls[] = ['loc' => StoreContext::storeUrl($s, $path), 'lastmod' => $lastmod ? \Illuminate\Support\Carbon::parse($lastmod)->toAtomString() : null, 'priority' => $priority];
            };
            $products = Product::withoutGlobalScopes()->where('user_id', $s->user_id)->where('store_active', true)
                ->whereNull('pricing_error')->where('sale_price', '>', 0)->whereNotNull('slug')->orderBy('id')->get(['slug', 'category_id', 'updated_at']);
            $add('', $products->max('updated_at'), '1.0');
            $add('/produtos', $products->max('updated_at'), '0.8');
            $withProducts = $products->pluck('category_id')->filter()->unique();
            Category::withoutGlobalScopes()->where('user_id', $s->user_id)->where('store_visible', true)->whereNotNull('slug')
                ->whereIn('id', $withProducts)->orderBy('store_position')->get(['slug', 'updated_at'])
                ->each(fn ($c) => $add('/categoria/'.$c->slug, $c->updated_at, '0.8'));
            $products->each(fn ($p) => $add('/produto/'.$p->slug, $p->updated_at, '0.7'));
            foreach (array_keys(self::PAGES) as $page) {
                $add('/'.$page, null, '0.3');
            }
        }
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'."\n";
        foreach ($urls as $u) {
            $xml .= '  <url><loc>'.htmlspecialchars($u['loc'], ENT_XML1).'</loc>'.($u['lastmod'] ? '<lastmod>'.$u['lastmod'].'</lastmod>' : '')."<priority>{$u['priority']}</priority></url>\n";
        }
        $xml .= "</urlset>\n";

        return response($xml)->header('Content-Type', 'application/xml; charset=UTF-8')->header('Cache-Control', 'public, max-age=3600');
    }

    public function robots(Request $request): Response
    {
        $lines = ['User-agent: *'];
        if ($own = StoreContext::forHost($request->getHost())) {
            if (! $own->hasLiveDomain()) {
                $lines[] = 'Disallow: /';
            } else {
                $lines[] = 'Allow: /';
                foreach ([...self::PRIVATE, 'api'] as $p) {
                    $lines[] = 'Disallow: /'.$p;
                }
                array_push($lines, '', 'Sitemap: '.StoreContext::storeUrl($own, '/sitemap.xml'));
            }

            return response(implode("\n", $lines)."\n")->header('Content-Type', 'text/plain; charset=UTF-8');
        }
        if ($this->liveStores()->isNotEmpty()) {
            array_push($lines, 'Allow: /loja/', 'Allow: /assets/', 'Allow: /storage/');
            foreach (self::PRIVATE as $p) {
                $lines[] = 'Disallow: /loja/*/'.$p;
            }
            array_push($lines, 'Disallow: /api/', 'Disallow: /', '', 'Sitemap: '.StoreMail::publicUrl('/sitemap.xml'));
        } else {
            $lines[] = 'Disallow: /';
        }

        return response(implode("\n", $lines)."\n")->header('Content-Type', 'text/plain; charset=UTF-8');
    }
}
