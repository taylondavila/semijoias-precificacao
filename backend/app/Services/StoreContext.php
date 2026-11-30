<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\User;

/**
 * Qual loja (conta) está sendo atendida nesta requisição. Cada conta tem a própria
 * loja em /loja/{store_slug}; a API da loja recebe o slug no cabeçalho X-Loja.
 * Sem slug (links antigos), vale a loja padrão: STORE_OWNER_EMAIL ou a primeira conta real com loja ativa.
 */
class StoreContext
{
    public const DEFAULTS = [
        'promo_messages' => [
            'Frete grátis acima de R$ 199,00',
            'Até 6x sem juros no cartão',
            'Semi Joias com garantia',
            'Embalagem especial para presente',
        ],
        'hero' => [
            'title' => 'Semi Joias que Valorizam o seu',
            'highlight' => 'Brilho',
            'subtitle' => 'Peças modernas, elegantes e com acabamento de alta qualidade.',
            'button_label' => 'Comprar Agora',
            'button_link' => '/loja/produtos',
        ],
        'whatsapp' => null,
        'whatsapp_message' => 'Olá! Vim pela loja virtual e gostaria de ajuda.',
        'free_shipping_min' => '199.00',
        'max_installments' => 6,
        'min_installment' => '5.00',
        'delivery_estimate' => 'De 3 a 10 dias úteis após a postagem',
        'dispatch_time' => 'Envio em até 24h',
        'shipping_options' => [
            ['name' => 'PAC – Econômico', 'price' => '12.90', 'days' => '5 a 8 dias úteis'],
            ['name' => 'SEDEX – Expresso', 'price' => '24.90', 'days' => '1 a 3 dias úteis'],
        ],
        'warranty' => 'Garantia de 6 meses contra defeitos de fabricação.',
        'contact_email' => null,
        'instagram' => null,
        'gift_wrap_price' => '5.90',
        'pix_discount_pct' => '5',
        'payment_methods' => ['pix', 'cartao', 'boleto'],
        'order_prefix' => 'PED',
        'order_expiry_hours' => 48,
        'payment_instructions' => 'Em instantes enviaremos o link de pagamento pelo WhatsApp e por e-mail.',
        'emails_enabled' => true,
        'order_notify_email' => null,
        'seo_title' => null,
        'seo_description' => null,
        'google_site_verification' => null,
        'ga4_id' => null,
        'meta_pixel_id' => null,
    ];

    public const DEMO_EMAIL = 'demo@semijoias.app';

    private bool $loaded = false;

    private ?Setting $settings = null;

    /** Loja pedida pelo endereço (/loja/{slug}) ou pelo cabeçalho X-Loja da API. */
    public function useSlug(?string $slug): void
    {
        $this->loaded = true;
        // Lojas ligadas que ainda não ganharam endereço (contas antigas) recebem um agora.
        Setting::withoutGlobalScopes()->whereNull('store_slug')->where('store_enabled', true)->get()->each->ensureSlug();
        $this->settings = $slug === null ? $this->defaultStore() : Setting::withoutGlobalScopes()
            ->where('store_slug', mb_strtolower($slug))->where('store_enabled', true)->first();
    }

    /** Loja escolhida diretamente (ex.: pelo domínio próprio). */
    public function use(Setting $s): void
    {
        $this->loaded = true;
        $this->settings = $s;
    }

    /**
     * Loja que tem este domínio próprio (com ou sem "www."). Vale antes da verificação,
     * porque é assim que a verificação confirma que o domínio chega aqui.
     */
    public static function forHost(?string $host): ?Setting
    {
        $h = self::normalizeHost((string) $host);
        if ($h === null) {
            return null;
        }
        $alt = str_starts_with($h, 'www.') ? substr($h, 4) : 'www.'.$h;

        return Setting::withoutGlobalScopes()->whereIn('custom_domain', [$h, $alt])->where('store_enabled', true)->first();
    }

    /** "https://WWW.Loja.com.br/x" → "www.loja.com.br"; null se não for um nome de domínio válido. */
    public static function normalizeHost(string $value): ?string
    {
        $h = mb_strtolower(trim($value));
        $h = preg_replace('#^[a-z][a-z0-9+.-]*://#', '', $h);
        $h = preg_replace('#[/?\#].*$#', '', $h);
        $h = rtrim(preg_replace('#:\d+$#', '', $h), '.');
        if (strlen($h) > 190 || ! preg_match('/^(?=.{4,190}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/', $h)) {
            return null;
        }

        return $h;
    }

    /** Domínio principal do sistema (o do Easypanel), para onde o DNS dos domínios próprios aponta. */
    public static function mainHost(): string
    {
        return (string) parse_url((string) config('store.public_url'), PHP_URL_HOST);
    }

    public function settings(): ?Setting
    {
        if (! $this->loaded) {
            $this->loaded = true;
            $this->settings = $this->defaultStore();
        }

        return $this->settings;
    }

    /**
     * Loja usada quando o endereço não diz qual é (links antigos /loja/...).
     * STORE_OWNER_EMAIL define; sem ele, a primeira conta real com loja ativa (a demo fica por último).
     */
    public function defaultStore(): ?Setting
    {
        $email = config('store.owner_email');
        if ($email) {
            $userId = User::where('email', $email)->value('id');

            return $userId ? Setting::withoutGlobalScopes()->firstOrCreate(['user_id' => $userId]) : null;
        }

        return Setting::withoutGlobalScopes()->where('store_enabled', true)
            ->orderByRaw('CASE WHEN user_id IN (SELECT id FROM users WHERE email = ?) THEN 1 ELSE 0 END', [self::DEMO_EMAIL])
            ->orderBy('id')->first();
    }

    /** Endereço público da loja de uma conta: o domínio próprio (se verificado) ou /loja/{slug}. */
    public static function storeUrl(Setting|int $owner, string $path = '', ?string $base = null): string
    {
        $s = self::owner($owner);
        if ($s->hasLiveDomain()) {
            return 'https://'.$s->custom_domain.$path;
        }

        return ($base !== null ? rtrim($base, '/') : rtrim((string) config('store.public_url'), '/')).self::storePath($s, $path);
    }

    /** Caminho da loja de uma conta no domínio principal: /loja/{slug}{path}. */
    public static function storePath(Setting|int $owner, string $path = ''): string
    {
        return '/loja/'.self::owner($owner)->ensureSlug().$path;
    }

    private static function owner(Setting|int $owner): Setting
    {
        return $owner instanceof Setting ? $owner : Setting::withoutGlobalScopes()->firstOrCreate(['user_id' => $owner]);
    }

    public function ownerId(): int
    {
        $s = $this->settings();
        abort_if(! $s, 404, 'A loja virtual ainda não foi ativada.');

        return $s->user_id;
    }

    /** Configuração completa (defaults + o que o administrador salvou). */
    public function config(?Setting $s = null): array
    {
        $saved = ($s ?? $this->settings())?->store_config ?? [];
        $cfg = array_replace(self::DEFAULTS, array_intersect_key($saved, self::DEFAULTS));
        $cfg['hero'] = array_replace(self::DEFAULTS['hero'], is_array($saved['hero'] ?? null) ? $saved['hero'] : []);

        return $cfg;
    }

    /**
     * Por que um produto aparece (ou não) na loja pública, em linguagem simples.
     * Usado no painel para explicar à dona o que falta.
     */
    public function visibility(\App\Models\Product $p): array
    {
        $issues = [];
        $notes = [];
        $own = Setting::withoutGlobalScopes()->where('user_id', $p->user_id)->first();
        if (! $p->store_active) {
            $issues[] = 'Marque "Publicar na loja" e salve.';
        }
        if (! $own?->store_enabled) {
            $issues[] = 'A loja virtual está desligada. Ligue em Configurações › Loja virtual › Loja no ar.';
        }
        if ($p->pricing_error) {
            $issues[] = 'O preço não pôde ser calculado: '.$p->pricing_error;
        } elseif ((float) $p->sale_price <= 0) {
            $issues[] = 'O produto está sem preço de venda.';
        }
        if (! $p->slug) {
            $issues[] = 'O produto está sem endereço na loja (slug). Salve o produto de novo para gerar.';
        }
        if ($p->store_active && (float) $p->stock_qty <= 0 && ! $p->allow_preorder) {
            $notes[] = 'Sem estoque: aparece na loja como esgotado, sem botão de comprar.';
        }
        if ($p->category && ! $p->category->store_visible) {
            $notes[] = 'A categoria "'.$p->category->name.'" está escondida do menu da loja, mas o produto aparece na busca e em Todos os produtos.';
        }
        if ($p->store_active && ! $p->images()->exists() && ! $p->photo_path) {
            $notes[] = 'Sem foto: aparece com uma imagem genérica.';
        }

        return ['visible' => ! $issues, 'issues' => $issues, 'notes' => $notes];
    }
}
