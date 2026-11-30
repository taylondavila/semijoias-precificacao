<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\StoreBanner;
use App\Services\Store\Checkout;
use App\Services\Store\Reservations;
use App\Services\StoreContext;
use App\Support\Pricing;
use App\Support\StorePrice;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * API pública da loja virtual. Só devolve campos de vitrine: preço de venda,
 * promoção, parcelas e disponibilidade. Custo, margem e lucro nunca saem daqui.
 */
class CatalogController extends Controller
{
    private const PER_PAGE = 24;

    public function __construct(private StoreContext $store, private Reservations $reservations, private Checkout $checkout) {}

    /** Usado na verificação do domínio próprio: só responde quando o domínio chega a uma loja. */
    public function domainCheck(\Illuminate\Http\Request $request)
    {
        $s = StoreContext::forHost($request->getHost());
        abort_unless($s && $s->custom_domain_token, 404);

        return response()->json(['token' => $s->custom_domain_token])->header('Cache-Control', 'no-store');
    }

    /** Configuração pública: nome, faixa promocional, banner, WhatsApp e categorias. */
    public function config()
    {
        $ownerId = $this->store->ownerId();
        $s = $this->store->settings();
        $cfg = $this->store->config();

        return [
            'store_name' => $s->store_name,
            'slug' => $s->ensureSlug(),
            'logo_url' => $s->logo_url,
            'promo_messages' => array_values(array_filter($cfg['promo_messages'] ?? [])),
            'hero' => $cfg['hero'],
            'whatsapp' => $cfg['whatsapp'],
            'whatsapp_message' => $cfg['whatsapp_message'],
            'free_shipping_min' => $cfg['free_shipping_min'],
            'max_installments' => (int) $cfg['max_installments'],
            'delivery_estimate' => $cfg['delivery_estimate'],
            'dispatch_time' => $cfg['dispatch_time'],
            'warranty' => $cfg['warranty'],
            'contact_email' => $cfg['contact_email'],
            'instagram' => $cfg['instagram'],
            'pix_discount_pct' => (string) Pricing::d($cfg['pix_discount_pct'] ?? 0)->strippedOfTrailingZeros(),
            'gift_wrap_price' => filled($cfg['gift_wrap_price']) && (float) $cfg['gift_wrap_price'] > 0 ? (string) Pricing::d($cfg['gift_wrap_price'])->toScale(2) : null,
            'payment_methods' => $this->checkout->paymentMethods(),
            'online_payment' => app(\App\Services\Payments\OrderPayments::class)->enabled(),
            'emails' => \App\Services\Store\StoreMail::configured() && (bool) ($cfg['emails_enabled'] ?? true),
            'categories' => $this->categories($ownerId),
            'seo' => ['title' => $cfg['seo_title'] ?: null, 'description' => $cfg['seo_description'] ?: null],
            'analytics' => ['ga4' => $cfg['ga4_id'] ?: null, 'meta_pixel' => $cfg['meta_pixel_id'] ?: null],
        ];
    }

    /** Seções da página inicial. */
    public function home()
    {
        $base = fn () => $this->visible();
        [$expr, $b] = StorePrice::sql();

        $sections = [
            'featured' => $base()->where('featured', true)->orderByDesc('sold_count')->orderByDesc('published_at'),
            'best_sellers' => $base()->where('sold_count', '>', 0)->orderByDesc('sold_count'),
            'new_arrivals' => $base()->orderByRaw('COALESCE(products.published_at, products.created_at) DESC'),
            'promotions' => $base()->whereRaw("$expr < products.sale_price", $b)->orderByRaw("$expr ASC", $b),
        ];
        $out = [];
        foreach ($sections as $key => $q) {
            $out[$key] = $this->primed($q->limit(12)->get())->map(fn ($p) => $this->card($p))->all();
        }
        // Sem destaques marcados ainda: mostra os mais recentes para a vitrine não ficar vazia.
        if (! $out['featured']) {
            $out['featured'] = array_slice($out['new_arrivals'], 0, 6);
        }
        $out['banners'] = $this->banners();

        return $out;
    }

    public function products(Request $request)
    {
        $f = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'categoria' => ['nullable', 'string', 'max:600'],
            'preco_min' => ['nullable', 'numeric', 'min:0'],
            'preco_max' => ['nullable', 'numeric', 'min:0'],
            'desconto_min' => ['nullable', 'integer', 'min:1', 'max:90'],
            'disponivel' => ['nullable', 'boolean'],
            'promocao' => ['nullable', 'boolean'],
            'novidades' => ['nullable', 'boolean'],
            'ordem' => ['nullable', Rule::in(['relevancia', 'menor_preco', 'maior_preco', 'novidades', 'mais_vendidos'])],
            'page' => ['nullable', 'integer', 'min:1'],
            'ids' => ['nullable', 'string', 'max:2000', 'regex:/^\d+(,\d+)*$/'],
        ]);
        [$expr, $b] = StorePrice::sql();

        $slugs = array_values(array_filter(array_map('trim', explode(',', $f['categoria'] ?? ''))));
        $cats = collect();
        if ($slugs) {
            $cats = Category::withoutGlobalScopes()->where('user_id', $this->store->ownerId())->whereIn('slug', $slugs)->get();
            abort_if($cats->isEmpty(), 404, 'Categoria não encontrada.');
        }

        $q = $this->filtered($f);
        if ($cats->isNotEmpty()) {
            $q->whereIn('products.category_id', $cats->pluck('id'));
        }

        match ($f['ordem'] ?? 'relevancia') {
            'menor_preco' => $q->orderByRaw("$expr ASC", $b),
            'maior_preco' => $q->orderByRaw("$expr DESC", $b),
            'novidades' => $q->orderByRaw('COALESCE(products.published_at, products.created_at) DESC'),
            'mais_vendidos' => $q->orderByDesc('products.sold_count'),
            default => $q->orderByDesc('products.featured')->orderByDesc('products.sold_count')
                ->orderByRaw('COALESCE(products.published_at, products.created_at) DESC'),
        };
        $q->orderBy('products.id');

        $page = $q->paginate(self::PER_PAGE);

        // Contagem por categoria com os demais filtros aplicados (filtro lateral).
        $counts = $this->filtered($f)->reorder()->whereNotNull('products.category_id')
            ->groupBy('products.category_id')->selectRaw('products.category_id, count(*) as total')
            ->pluck('total', 'category_id');
        $facets = collect($this->categories($this->store->ownerId(), true))
            ->map(fn ($c) => ['name' => $c['name'], 'slug' => $c['slug'], 'count' => (int) ($counts[$c['id']] ?? 0)])
            ->values()->all();

        return [
            'data' => $this->primed(collect($page->items()))->map(fn ($p) => $this->card($p))->all(),
            'total' => $page->total(),
            'current_page' => $page->currentPage(),
            'last_page' => $page->lastPage(),
            'per_page' => self::PER_PAGE,
            'category' => $cats->count() === 1 ? ['name' => $cats->first()->name, 'slug' => $cats->first()->slug] : null,
            'facets' => ['categories' => $facets, 'total' => (int) $counts->sum()],
        ];
    }

    /** Aplica busca, preço, desconto, disponibilidade e promoção (tudo menos categoria). */
    private function filtered(array $f): Builder
    {
        [$expr, $b] = StorePrice::sql();
        $q = $this->visible();
        if ($s = trim($f['q'] ?? '')) {
            $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $s).'%';
            $q->where(fn ($w) => $w->where('products.name', 'ilike', $like)->orWhere('products.sku', 'ilike', $like)
                ->orWhere('products.description', 'ilike', $like));
        }
        if (isset($f['preco_min'])) {
            $q->whereRaw("$expr >= ?", [...$b, $f['preco_min']]);
        }
        if (isset($f['preco_max'])) {
            $q->whereRaw("$expr <= ?", [...$b, $f['preco_max']]);
        }
        if (! empty($f['disponivel'])) {
            $q->where('products.stock_qty', '>', 0);
        }
        if (! empty($f['promocao'])) {
            $q->whereRaw("$expr < products.sale_price", $b);
        }
        if (! empty($f['novidades'])) {
            $q->where('products.published_at', '>=', now()->subDays(45));
        }
        if (! empty($f['ids'])) {
            $q->whereIn('products.id', array_slice(explode(',', $f['ids']), 0, 100));
        }
        if (! empty($f['desconto_min'])) {
            // preço vigente <= preço cheio x (1 - desconto%)
            $q->whereRaw("$expr < products.sale_price", $b)
                ->whereRaw("$expr <= products.sale_price * ?", [...$b, 1 - $f['desconto_min'] / 100]);
        }

        return $q;
    }

    public function show(string $slug)
    {
        $p = $this->visible()->with('images')->where('products.slug', $slug)->first();
        abort_if(! $p, 404, 'Produto não encontrado.');

        $related = $this->visible()->where('products.id', '!=', $p->id)
            ->when($p->category_id, fn ($q) => $q->where('products.category_id', $p->category_id))
            ->orderByDesc('products.sold_count')->orderByDesc('products.published_at')->limit(6)->get();
        $this->primed($related->concat([$p]));

        $cfg = $this->store->config();

        return [
            ...$this->card($p),
            'description' => $p->description,
            'material_finish' => $p->material_finish,
            'dimensions' => $p->dimensions,
            'weight_grams' => $p->weight_grams,
            'warranty' => $p->warranty ?: $cfg['warranty'],
            'delivery_estimate' => $cfg['delivery_estimate'],
            'seo_title' => $p->seo_title ?: $p->name,
            'seo_description' => $p->seo_description ?: str($p->description ?? '')->squish()->limit(155)->toString(),
            'images' => $this->images($p),
            'related' => $related->map(fn ($r) => $this->card($r))->all(),
        ];
    }

    /**
     * Cotação de frete pelas regras configuradas no painel (valor fixo por modalidade
     * e frete grátis acima do mínimo). Integração com transportadora entra depois.
     */
    public function shipping(Request $request)
    {
        $data = $request->validate([
            'cep' => ['required', 'string', 'regex:/^\d{5}-?\d{3}$/'],
            'subtotal' => ['nullable', 'numeric', 'min:0'],
        ]);
        $this->store->ownerId();
        $opts = $this->checkout->shippingOptions(Pricing::d($data['subtotal'] ?? 0));

        return ['cep' => preg_replace('/\D/', '', $data['cep']), ...$opts];
    }

    /** Banners no ar, na ordem definida no painel. */
    public function banners(): array
    {
        return StoreBanner::withoutGlobalScopes()->where('user_id', $this->store->ownerId())->live()
            ->orderBy('position')->orderBy('id')->limit(10)->get()
            ->map(fn (StoreBanner $b) => [
                'id' => $b->id, 'title' => $b->title, 'highlight' => $b->highlight, 'subtitle' => $b->subtitle,
                'button_label' => $b->button_label, 'link' => $b->link, 'image' => $b->image_url, 'mobile_image' => $b->mobile_image_url,
            ])->all();
    }

    /** Produtos publicados da dona da loja, com preço válido. */
    private function visible(): Builder
    {
        return Product::withoutGlobalScopes()
            ->with('category:id,name,slug')
            ->where('products.user_id', $this->store->ownerId())
            ->where('products.store_active', true)
            ->whereNull('products.pricing_error')
            ->where('products.sale_price', '>', 0);
    }

    private function categories(int $ownerId, bool $withId = false): array
    {
        return Category::withoutGlobalScopes()
            ->where('user_id', $ownerId)
            ->where('store_visible', true)
            ->whereIn('type', ['produto', 'ambos'])
            ->whereExists(fn ($q) => $q->from('products')->whereColumn('products.category_id', 'categories.id')
                ->where('products.store_active', true)->whereNull('products.pricing_error')->where('products.sale_price', '>', 0))
            ->orderBy('store_position')->orderBy('name')
            ->get(['id', 'name', 'slug'])
            ->map(fn ($c) => $withId ? ['id' => $c->id, 'name' => $c->name, 'slug' => $c->slug] : ['name' => $c->name, 'slug' => $c->slug])
            ->all();
    }

    /** Dados de vitrine de um produto (lista, card e base do detalhe). */
    private function card(Product $p): array
    {
        $cfg = $this->store->config();
        $stock = (int) floor((float) $p->stock_qty) - $this->reservations->of($p->id);
        $available = $stock > 0 || $p->allow_preorder;
        $images = $this->images($p);

        return [
            'id' => $p->id,
            'slug' => $p->slug,
            'name' => $p->name,
            'sku' => $p->sku,
            'category' => $p->category ? ['name' => $p->category->name, 'slug' => $p->category->slug] : null,
            'image' => $images[0]['url'] ?? null,
            ...StorePrice::forProduct($p, (int) $cfg['max_installments'], $cfg['min_installment']),
            'available' => $available,
            'preorder' => $stock <= 0 && $p->allow_preorder,
            'max_quantity' => $stock > 0 ? min($stock, 99) : ($p->allow_preorder ? 10 : 0),
            'low_stock' => $stock > 0 && $stock <= 3,
            'featured' => $p->featured,
            'is_new' => $p->published_at !== null && $p->published_at->gt(now()->subDays(45)),
        ];
    }

    /** Carrega de uma vez o estoque reservado dos produtos da lista. */
    private function primed(\Illuminate\Support\Collection $items): \Illuminate\Support\Collection
    {
        $this->reservations->forget();
        $this->reservations->for($items->pluck('id'));

        return $items;
    }

    private function images(Product $p): array
    {
        $out = [];
        if ($p->photo_url) {
            $out[] = ['url' => $p->photo_url, 'alt' => $p->name];
        }
        if ($p->relationLoaded('images')) {
            foreach ($p->images as $img) {
                $out[] = ['url' => $img->url, 'alt' => $img->alt ?: $p->name];
            }
        } elseif (! $out) {
            $first = $p->images()->first();
            if ($first) {
                $out[] = ['url' => $first->url, 'alt' => $first->alt ?: $p->name];
            }
        }

        return $out;
    }
}
