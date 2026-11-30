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
                $this->settings = Setting::withoutGlobalScopes()->where('store_enabled', true)->orderBy('id')->first();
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
}
