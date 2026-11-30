<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\User;

/**
 * Descobre qual conta do sistema de precificação é dona da loja virtual.
 *
 * Ordem: STORE_OWNER_EMAIL (variável de ambiente), senão a primeira conta
 * com "Loja virtual ativa" ligada nas configurações.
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

    public function settings(): ?Setting
    {
        if (! $this->loaded) {
            $this->loaded = true;
            $email = config('store.owner_email');
            if ($email) {
                $userId = User::where('email', $email)->value('id');
                $this->settings = $userId ? Setting::withoutGlobalScopes()->firstOrCreate(['user_id' => $userId]) : null;
            } else {
                // Sem STORE_OWNER_EMAIL: a loja ativa de uma conta real tem prioridade sobre a conta de demonstração.
                $this->settings = Setting::withoutGlobalScopes()->where('store_enabled', true)
                    ->orderByRaw('CASE WHEN user_id IN (SELECT id FROM users WHERE email = ?) THEN 1 ELSE 0 END', [self::DEMO_EMAIL])
                    ->orderBy('id')->first();
            }
        }

        return $this->settings;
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
        $public = $this->settings();
        if (! $p->store_active) {
            $issues[] = 'Marque "Publicar na loja" e salve.';
        }
        if (! $own?->store_enabled) {
            $issues[] = 'A loja virtual está desligada. Ligue em Configurações › Loja virtual › Loja no ar.';
        } elseif ($public && $public->user_id !== $p->user_id) {
            $issues[] = 'A loja pública está mostrando os produtos de outra conta ('.($public->store_name ?: 'outra loja').'). Desligue a loja na outra conta ou defina STORE_OWNER_EMAIL no servidor.';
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
